import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { Chat } from "../models/Chat.js";
import { WeeklySnapshot } from "../models/WeeklySnapshot.js";
import { env } from "../config/env.js";
import { getChat, sendChatMessage, validateChatInput } from "./chatController.js";
import app from "../app.js";

const response = () => {
  const res = new EventEmitter();
  Object.assign(res, { statusCode: 200, frames: [], headersSent: false, destroyed: false,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return this; },
    set() { return this; }, flushHeaders() { this.headersSent = true; },
    write(frame) { this.frames.push(JSON.parse(frame.slice(6))); },
    end() { this.writableEnded = true; }
  });
  return res;
};
const next = (error) => { throw error; };

test("chat input rejects empty, oversized and invalid-mode requests", () => {
  for (const body of [null, {}, { message: " " }, { message: 42 }, { message: "a".repeat(4001) }, { message: "Hi", mode: "admin" }]) {
    assert.ok(validateChatInput(body));
  }
  assert.equal(validateChatInput({ message: "Explain BFS", mode: "placement" }), null);
});

test("chat history uses only the authenticated account", async () => {
  const original = Chat.findOne;
  Chat.findOne = (filter) => {
    assert.deepEqual(filter, { user: "authenticated-user" });
    return { lean: async () => ({ messages: [{ role: "user", content: "Explain DFS" }] }) };
  };
  try {
    const res = response();
    await getChat({ user: { _id: "authenticated-user" }, query: { user: "another-user" } }, res, next);
    assert.equal(res.payload.messages[0].content, "Explain DFS");
  } finally { Chat.findOne = original; }
});

test("chat gracefully rejects missing configuration and concurrent turns", async () => {
  const key = env.openAiApiKey;
  const update = Chat.updateOne;
  const find = Chat.findOneAndUpdate;
  try {
    env.openAiApiKey = "";
    let res = response();
    const req = { user: { _id: "user" }, body: { message: "Explain BFS" } };
    await sendChatMessage(req, res, next);
    assert.equal(res.statusCode, 503);
    env.openAiApiKey = "test-key";
    Chat.updateOne = async () => ({});
    Chat.findOneAndUpdate = async (filter) => {
      assert.equal(filter.user, "user");
      assert.ok(filter.busyUntil.$lte instanceof Date);
      return null;
    };
    res = response();
    await sendChatMessage(req, res, next);
    assert.equal(res.statusCode, 429);
  } finally {
    env.openAiApiKey = key;
    Chat.updateOne = update;
    Chat.findOneAndUpdate = find;
  }
});

test("completed turns stream and persist; failed turns release the lease without saving", async () => {
  const originals = { key: env.openAiApiKey, update: Chat.updateOne, find: Chat.findOneAndUpdate, snapshot: WeeklySnapshot.findOne, fetch: globalThis.fetch };
  try {
    env.openAiApiKey = "test-only-key";
    for (const fail of [false, true]) {
      let persisted = false;
      let released = false;
      Chat.updateOne = async (filter, update) => {
        assert.ok(filter.user === "user" || filter._id === "chat-id");
        if (update.$set?.busyUntil?.getTime() === 0) released = true;
      };
      Chat.findOneAndUpdate = async (filter, update) => {
        if (update.$push) {
          persisted = true;
          released = update.$set?.busyUntil?.getTime() === 0;
          assert.equal(filter._id, "chat-id");
          assert.equal(update.$push.messages.$slice, -40);
          return { messages: update.$push.messages.$each };
        }
        assert.equal(filter.user, "user");
        return { _id: "chat-id", messages: [] };
      };
      WeeklySnapshot.findOne = (filter) => {
        assert.equal(filter.user, "user");
        return { sort: () => ({ lean: async () => null }) };
      };
      globalThis.fetch = async (_url, options) => {
        const input = JSON.parse(options.body);
        assert.match(input.input.at(-1).content, /Explain BFS/);
        const events = fail
          ? [{ type: "response.output_text.delta", delta: "Partial" }, { type: "response.incomplete" }]
          : [{ type: "response.output_text.delta", delta: "Use a queue for BFS." }, { type: "response.completed", response: { status: "completed" } }];
        return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""), { headers: { "Content-Type": "text/event-stream" } });
      };
      const res = response();
      await sendChatMessage({ user: { _id: "user" }, body: { message: "Explain BFS", user: "another-user" } }, res, next);
      assert.equal(persisted, !fail);
      assert.equal(released, true);
      assert.equal(res.frames.at(-1).type, fail ? "error" : "done");
      if (!fail) assert.equal(res.frames.at(-1).messages[1].content, "Use a queue for BFS.");
    }
  } finally {
    env.openAiApiKey = originals.key;
    Chat.updateOne = originals.update;
    Chat.findOneAndUpdate = originals.find;
    WeeklySnapshot.findOne = originals.snapshot;
    globalThis.fetch = originals.fetch;
  }
});

test("both chat endpoints reject unauthenticated requests", async () => {
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  try {
    const url = `http://127.0.0.1:${server.address().port}/api/chat`;
    for (const method of ["GET", "POST"]) {
      const result = await fetch(url, { method });
      assert.equal(result.status, 401);
      assert.equal((await result.json()).message, "Authentication required.");
    }
  } finally { await new Promise((resolve) => server.close(resolve)); }
});
