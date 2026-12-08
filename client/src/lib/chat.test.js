import test from "node:test";
import assert from "node:assert/strict";
import { readChatStream } from "./chat.js";

const bodyFrom = (frames) => {
  const bytes = new TextEncoder().encode(frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join(""));
  return new ReadableStream({ start(controller) {
    for (let index = 0; index < bytes.length; index += 3) controller.enqueue(bytes.slice(index, index + 3));
    controller.close();
  } });
};

test("chat stream handles fragmented frames and UTF-8", async () => {
  const events = [];
  await readChatStream(bodyFrom([{ type: "delta", text: "Hello 👋" }, { type: "done", messages: [] }]), (event) => events.push(event));
  assert.equal(events[0].text, "Hello 👋");
  assert.equal(events[1].type, "done");
});

test("chat stream reports provider errors and interrupted connections", async () => {
  await assert.rejects(readChatStream(bodyFrom([{ type: "error", message: "Try again" }]), () => {}), /Try again/);
  await assert.rejects(readChatStream(bodyFrom([{ type: "delta", text: "Partial" }]), () => {}), /interrupted/);
});

test("chat displays the safe diagnostic code returned by the server", async () => {
  await assert.rejects(readChatStream(bodyFrom([
    { type: "error", code: "AI_QUOTA_EXHAUSTED", message: "Check the project's API quota." }
  ]), () => {}), /API quota.*AI_QUOTA_EXHAUSTED/);
});
