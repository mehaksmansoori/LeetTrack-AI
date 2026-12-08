import { useEffect, useRef, useState } from "react";
import { MessageCircle, Send, X, LoaderCircle } from "lucide-react";
import { apiRequest } from "../lib/api";
import { sendChat } from "../lib/chat";

const suggestions = ["What should I practice next?", "Explain dynamic programming with an example", "Help me debug a DSA solution"];

// React escapes all content; code is displayed as text, never executed or rendered as HTML.
const MessageContent = ({ content }) => content.split(/(```[\s\S]*?```)/g).map((part, index) => {
  if (part.startsWith("```")) {
    const code = part.slice(3, -3);
    const newline = code.indexOf("\n");
    const language = newline === -1 ? "Code" : code.slice(0, newline).trim() || "Code";
    return <div key={index} className="my-3 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg-inset)]">
      <p className="border-b border-[var(--border)] px-3 py-1 text-xs text-[var(--text-muted)]">{language}</p>
      <pre className="overflow-x-auto p-3 text-xs leading-6"><code>{newline === -1 ? code : code.slice(newline + 1)}</code></pre>
    </div>;
  }
  return <span key={index} className="whitespace-pre-wrap [overflow-wrap:anywhere]">{part}</span>;
});

const ChatCoach = ({ token, mode, snapshot }) => {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const [available, setAvailable] = useState(true);
  const [retryLoad, setRetryLoad] = useState(0);
  const end = useRef(null);
  const composer = useRef(null);
  const request = useRef(null);
  const launcher = useRef(null);
  const busy = useRef(false);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (!open || ready) return;
    let active = true;
    setLoading(true);
    setError("");
    apiRequest("/chat", { token }).then((result) => {
      if (!active) return;
      setMessages(result.messages);
      setAvailable(result.available);
      setReady(true);
    }).catch((failure) => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [open, ready, token, retryLoad]);

  useEffect(() => {
    if (open) end.current?.scrollIntoView({ block: "nearest" });
  }, [messages, pending, open]);

  useEffect(() => { if (open) composer.current?.focus(); }, [open, ready]);

  const close = () => { setOpen(false); launcher.current?.focus(); };

  const submit = async (event) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || busy.current || !ready || !available) return;
    busy.current = true;
    const controller = new AbortController();
    request.current = controller;
    setError("");
    setDraft("");
    setPending({ question: message, answer: "" });
    try {
      await sendChat({ token, message, mode, signal: controller.signal, onEvent: (data) => {
        if (data.type === "delta") setPending((current) => current ? { ...current, answer: current.answer + data.text } : current);
        if (data.type === "done") { setMessages(data.messages); setPending(null); }
      } });
    } catch (failure) {
      if (failure.name !== "AbortError") {
        setError(failure.message);
        setDraft(message);
      }
      setPending(null);
    } finally {
      busy.current = false;
      request.current = null;
      composer.current?.focus();
    }
  };

  const bubble = (role, content, key) => <div key={key} className={`max-w-[95%] rounded-2xl border border-[var(--border)] px-4 py-3 ${role === "user" ? "ml-auto bg-[var(--accent-soft)]" : "mr-auto bg-[var(--bg-card)]"}`}>
    <p className="mb-1 text-xs font-semibold text-[var(--text-muted)]">{role === "user" ? "You" : "DSA Coach"}</p>
    <div className="text-sm leading-7 text-[var(--text-primary)]"><MessageContent content={content} /></div>
  </div>;

  return <>
    <button ref={launcher} type="button" onClick={() => setOpen((current) => !current)} aria-expanded={open} aria-controls="dsa-chat" className="primary-button fixed bottom-5 right-5 z-40 shadow-xl">
      <MessageCircle className="h-5 w-5" /> Ask DSA Coach
    </button>
    {open ? <section id="dsa-chat" role="region" aria-label="DSA Coach chat" onKeyDown={(event) => { if (event.key === "Escape") close(); }} className="fixed bottom-0 right-0 z-50 flex h-[min(720px,100dvh)] w-full flex-col overflow-hidden border border-[var(--border)] bg-[var(--bg)] shadow-2xl sm:bottom-5 sm:right-5 sm:h-[min(720px,calc(100dvh-40px))] sm:w-[440px] sm:rounded-3xl">
      <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] bg-[var(--bg-card)] p-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold"><MessageCircle className="h-5 w-5 text-[var(--accent)]" /> DSA Coach</h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">{snapshot ? `Based on your LeetCode sync · ${mode} prep` : "Ask anything about DSA · Sync for personal guidance"}</p>
        </div>
        <button type="button" onClick={close} aria-label="Close DSA Coach" className="rounded-lg p-2 hover:bg-[var(--bg-inset)]"><X className="h-5 w-5" /></button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4" aria-label="Chat messages" aria-busy={Boolean(pending || loading)}>
        {loading ? <p role="status" className="text-sm text-[var(--text-secondary)]">Loading your conversation…</p> : null}
        {ready && !messages.length && !pending ? <div className="space-y-4">
          <p className="text-sm leading-7 text-[var(--text-secondary)]">Ask for a hint, paste a solution to debug, or find your next practice topic. I’ll use your synced progress when it’s available.</p>
          {suggestions.map((suggestion) => <button key={suggestion} type="button" disabled={!available} onClick={() => { setDraft(suggestion); composer.current?.focus(); }} className="block w-full rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-3 text-left text-sm hover:border-[var(--accent)]">{suggestion}</button>)}
        </div> : null}
        {messages.map((message, index) => bubble(message.role, message.content, message._id || index))}
        {pending ? <>{bubble("user", pending.question, "pending-user")}{pending.answer ? bubble("assistant", pending.answer, "pending-assistant") : <p role="status" className="flex items-center gap-2 text-sm text-[var(--text-secondary)]"><LoaderCircle className="h-4 w-4 animate-spin" /> Coach is thinking…</p>}</> : null}
        <div ref={end} />
      </div>
      <div aria-live="polite" className="sr-only">{pending ? "Coach is replying" : "Ready for your question"}</div>
      <div className="border-t border-[var(--border)] bg-[var(--bg-card)] p-4">
        {!available ? <p role="status" className="mb-3 text-sm text-[var(--text-secondary)]">The AI coach hasn’t been enabled yet. Ask the app owner to configure the AI key.</p> : null}
        {error ? <div role="alert" className="mb-3 text-sm text-[var(--error-text)]">{error}{!ready ? <button type="button" className="ml-2 underline" onClick={() => setRetryLoad((count) => count + 1)}>Retry</button> : null}</div> : null}
        <form onSubmit={submit} className="flex items-end gap-2">
          <label htmlFor="coach-question" className="sr-only">Your DSA question</label>
          <textarea ref={composer} id="coach-question" rows={3} maxLength={4000} value={draft} onChange={(event) => setDraft(event.target.value)} disabled={!ready || !available || Boolean(pending)} placeholder="Ask a question or paste your code…" className="auth-input max-h-40 resize-none text-sm" onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form.requestSubmit(); } }} />
          <button type="submit" className="primary-button !rounded-xl !p-3" aria-label="Send question" disabled={!draft.trim() || !ready || !available || Boolean(pending)}><Send className="h-5 w-5" /></button>
        </form>
        <p className="mt-2 text-xs leading-5 text-[var(--text-muted)]">Questions and synced progress are sent to OpenAI. Recent 40 messages saved. Shift+Enter for a new line. Verify AI solutions.</p>
      </div>
    </section> : null}
  </>;
};

export default ChatCoach;
