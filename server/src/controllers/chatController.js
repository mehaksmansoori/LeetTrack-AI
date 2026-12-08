import { Chat } from "../models/Chat.js";
import { WeeklySnapshot } from "../models/WeeklySnapshot.js";
import { env } from "../config/env.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { buildChatContext, limitChatHistory, streamChatReply } from "../services/chatService.js";
import { describeChatFailure } from "../services/chatErrors.js";

export const validateChatInput = (body) => {
  if (typeof body?.message !== "string" || !body.message.trim() || body.message.length > 4000) {
    return "Enter a message between 1 and 4,000 characters.";
  }
  if (body.mode != null && !["internship", "placement"].includes(body.mode)) return "Choose a valid preparation mode.";
  return null;
};

export const getChat = asyncHandler(async (req, res) => {
  const chat = await Chat.findOne({ user: req.user._id }).lean();
  res.json({ messages: chat?.messages || [], available: Boolean(env.openAiApiKey) });
});

export const sendChatMessage = asyncHandler(async (req, res) => {
  const invalid = validateChatInput(req.body);
  if (invalid) return res.status(400).json({ message: invalid });
  if (!env.openAiApiKey) {
    return res.status(503).json({ message: "The AI coach is not configured yet. Add OPENAI_API_KEY on the server to enable chat." });
  }

  try {
    await Chat.updateOne({ user: req.user._id }, { $setOnInsert: { user: req.user._id, messages: [] } }, { upsert: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
  const now = new Date();
  const lease = new Date(now.getTime() + 60000);
  const chat = await Chat.findOneAndUpdate({
    user: req.user._id, busyUntil: { $lte: now }, nextRequestAt: { $lte: now }
  }, { $set: { busyUntil: lease, nextRequestAt: new Date(now.getTime() + 5000) } }, { new: true });
  if (!chat) return res.status(429).json({ message: "Please wait for the current reply, then try again in a few seconds." });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  const abort = () => { if (!res.writableEnded) controller.abort(); };
  res.on("close", abort);
  const send = (event) => { if (!res.destroyed) res.write(`data: ${JSON.stringify(event)}\n\n`); };
  let stage = "context";
  try {
    const snapshot = await WeeklySnapshot.findOne({ user: req.user._id }).sort({ capturedAt: -1 }).lean();
    const context = buildChatContext(snapshot, req.body.mode || req.user.preferredMode || "internship");
    const userMessage = { role: "user", content: req.body.message.trim(), createdAt: now };
    res.status(200).set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no"
    });
    res.flushHeaders();
    send({ type: "context", profileSynced: Boolean(snapshot), capturedAt: snapshot?.capturedAt });
    stage = "provider";
    let content = "";
    for await (const delta of streamChatReply({ messages: [...limitChatHistory(chat.messages), userMessage], context, signal: controller.signal })) {
      content += delta;
      if (content.length > 24000) throw new Error("Response too long.");
      send({ type: "delta", text: delta });
    }
    if (!content.trim() || controller.signal.aborted) throw new Error("No completed response.");
    const assistantMessage = { role: "assistant", content, createdAt: new Date() };
    stage = "save";
    const saved = await Chat.findOneAndUpdate({ _id: chat._id, busyUntil: lease }, {
      $push: { messages: { $each: [userMessage, assistantMessage], $slice: -40 } },
      $set: { busyUntil: new Date(0) }
    }, { new: true });
    if (!saved) throw new Error("Chat changed during reply.");
    send({ type: "done", messages: saved.messages });
    res.end();
  } catch (error) {
    const failure = describeChatFailure(error, { stage, timedOut: controller.signal.aborted });
    console.error("[chat] request failed", { code: failure.code, stage, status: failure.status });
    const message = `${failure.message} Your question is kept in the input so you can retry.`;
    // Release before ending the response: serverless hosts can freeze after res.end().
    try {
      await Chat.updateOne({ _id: chat._id, busyUntil: lease }, { $set: { busyUntil: new Date(0) } });
    } catch {
      console.error("[chat] lock release failed", { code: "CHAT_STORAGE_ERROR" });
    }
    if (res.headersSent) { send({ type: "error", code: failure.code, message }); res.end(); }
    else res.status(failure.status).json({ code: failure.code, message });
  } finally {
    clearTimeout(timer);
    res.off("close", abort);
  }
});
