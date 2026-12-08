import test from "node:test";
import assert from "node:assert/strict";
import { formatNumber } from "./utils.js";

test("missing and invalid statistics display Unavailable instead of NaN or zero", () => {
  for (const value of [null, undefined, "Unavailable", NaN, Infinity, -Infinity]) {
    assert.equal(formatNumber(value), "Unavailable");
  }
});

test("valid statistics preserve zero and number formatting", () => {
  assert.equal(formatNumber(0), "0");
  assert.equal(formatNumber(85), "85");
  assert.equal(formatNumber(123456), "1,23,456");
});
