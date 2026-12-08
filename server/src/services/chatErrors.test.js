import test from "node:test";
import assert from "node:assert/strict";
import { describeChatFailure, streamFailure } from "./chatErrors.js";

test("chat distinguishes actionable provider errors without exposing raw errors", () => {
  const cases = [
    [{ status: 401 }, "AI_AUTH_ERROR"],
    [{ status: 403 }, "AI_ACCESS_DENIED"],
    [{ status: 404 }, "AI_MODEL_UNAVAILABLE"],
    [{ status: 429, code: "insufficient_quota" }, "AI_QUOTA_EXHAUSTED"],
    [{ status: 429 }, "AI_RATE_LIMITED"],
    [{ status: 400 }, "AI_REQUEST_CONFIG_ERROR"],
    [{ status: 500 }, "AI_SERVICE_UNAVAILABLE"],
    [{ name: "APIConnectionTimeoutError" }, "AI_TIMEOUT"],
    [{ name: "APIConnectionError" }, "AI_SERVICE_UNAVAILABLE"],
    [{ code: "response_limit" }, "AI_RESPONSE_LIMIT"],
    [{}, "AI_REPLY_FAILED"]
  ];
  for (const [error, code] of cases) {
    const failure = describeChatFailure({ ...error, message: "Incorrect key: sk-private-secret", error: { message: "private question" } });
    assert.equal(failure.code, code);
    assert.doesNotMatch(JSON.stringify(failure), /sk-private|private question/);
  }
});

test("stream failure events preserve quota codes and token-limit reasons", () => {
  const error = streamFailure({ type: "response.failed", response: { error: { code: "insufficient_quota", message: "private" } } });
  assert.equal(describeChatFailure(error).code, "AI_QUOTA_EXHAUSTED");
  const limited = streamFailure({ type: "response.incomplete", response: { incomplete_details: { reason: "max_output_tokens" } } });
  assert.equal(describeChatFailure(limited).code, "AI_RESPONSE_LIMIT");
  assert.equal(describeChatFailure(streamFailure({ type: "error", code: "invalid_api_key" })).code, "AI_AUTH_ERROR");
});

test("database failures and enforced deadlines have separate diagnoses", () => {
  assert.equal(describeChatFailure(new Error("database password"), { stage: "save" }).code, "CHAT_STORAGE_ERROR");
  assert.equal(describeChatFailure(new Error(), { timedOut: true }).code, "AI_TIMEOUT");
});
