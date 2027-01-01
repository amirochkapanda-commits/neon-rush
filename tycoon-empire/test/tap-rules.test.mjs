import test from "node:test";
import assert from "node:assert/strict";
import { isTapAllowed } from "../tap-rules.mjs";

test("tap validation never applies a speed cooldown", () => {
  for (const [previous, current] of [[1000, 1000], [1000, 1001], [1000, 0], [0, 0], [999999, 1]]) {
    assert.equal(isTapAllowed(previous, current), true);
  }
});

test("invalid timestamps are rejected without limiting valid rapid taps", () => {
  for (const timestamp of [undefined, Number.NaN, Infinity, -1, "invalid", 1.5]) {
    assert.equal(isTapAllowed(0, timestamp), false);
  }
});
