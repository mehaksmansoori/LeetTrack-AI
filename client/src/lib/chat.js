const API_BASE = import.meta.env?.VITE_API_URL || "/api";

// A frame can be split across arbitrary network chunks, including UTF-8 characters.
export const readChatStream = async (body, onEvent) => {
  if (!body) throw new Error("Streaming is unavailable. Please try again.");
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let completed = false;
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let boundary;
      while ((boundary = buffer.indexOf("\n\n")) !== -1) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        if (!frame.startsWith("data: ")) continue;
        const event = JSON.parse(frame.slice(6));
        if (event.type === "error") throw new Error(`${event.message}${event.code ? ` (${event.code})` : ""}`);
        onEvent(event);
        if (event.type === "done") completed = true;
      }
      if (done) break;
    }
    if (!completed) throw new Error("The reply was interrupted. Your message has not been saved. Please try again.");
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
};

export const sendChat = async ({ token, message, mode, signal, onEvent }) => {
  const response = await fetch(`${API_BASE}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ message, mode }),
    signal
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(`${payload.message || "Couldn't reach the AI coach. Please try again."}${payload.code ? ` (${payload.code})` : ""}`);
  }
  await readChatStream(response.body, onEvent);
};
