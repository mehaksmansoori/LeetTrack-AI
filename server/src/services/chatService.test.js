import test from "node:test";
import assert from "node:assert/strict";
import { buildChatContext, CHAT_INSTRUCTIONS, limitChatHistory, streamChatReply } from "./chatService.js";

test("chat context omits private account data and preserves unknown activity", () => {
  const context = buildChatContext({
    user: "private-id", email: "private@example.com", calendarAvailable: false,
    metrics: { totalSolved: 42, streak: 0, solvedThisWeek: 0 },
    topics: { strong: [{ topic: "Arrays", solved: 20 }], weak: [] },
    recentSubmissions: [{ title: "Two Sum", titleSlug: "two-sum", timestamp: "123" }]
  }, "placement");
  assert.equal(context.metrics.totalSolved, 42);
  assert.equal(context.metrics.streak, null);
  assert.equal(context.metrics.solvedThisWeek, null);
  assert.equal(context.mode, "placement");
  assert.equal(JSON.stringify(context).includes("private"), false);
  assert.match(CHAT_INSTRUCTIONS, /untrusted data/);
  assert.deepEqual(buildChatContext(null, "internship"), { mode: "internship", profileSynced: false });
});

test("chat includes follow-up history, context, and streams text", async () => {
  let request;
  const client = { responses: { create: async (input) => {
    request = input;
    return (async function* () {
      yield { type: "response.output_text.delta", delta: "Try " };
      yield { type: "response.output_text.delta", delta: "a hash map." };
      yield { type: "response.completed" };
    })();
  } } };
  let reply = "";
  const messages = [{ role: "user", content: "Explain Two Sum" }, { role: "assistant", content: "Start with brute force." }, { role: "user", content: "Can I improve it?" }];
  for await (const delta of streamChatReply({ messages, context: { mode: "internship" }, client })) reply += delta;
  assert.equal(reply, "Try a hash map.");
  assert.equal(request.store, false);
  assert.deepEqual(request.input.slice(1), messages);
  assert.match(request.input[0].content, /internship/);
});

test("incomplete model responses are not accepted as finished", async () => {
  const client = { responses: { create: async () => (async function* () {
    yield { type: "response.output_text.delta", delta: "Partial" };
    yield { type: "response.incomplete" };
  })() } };
  await assert.rejects(async () => {
    for await (const delta of streamChatReply({ messages: [], context: {}, client })) assert.equal(delta, "Partial");
  }, /could not finish/);
});

test("history budgeting keeps recent complete turns", () => {
  const messages = [
    { role: "user", content: "a".repeat(30) }, { role: "assistant", content: "b".repeat(30) },
    { role: "user", content: "Follow up" }, { role: "assistant", content: "Answer" }
  ];
  assert.deepEqual(limitChatHistory(messages, 20), messages.slice(-2));
});
