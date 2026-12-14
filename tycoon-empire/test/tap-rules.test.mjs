import test from "node:test";
import assert from "node:assert/strict";
import { TAP_COOLDOWN_MS, isTapAllowed } from "../tap-rules.mjs";

test("the shared tap cooldown matches the API's 160ms anti-spam rule", () => {
  assert.equal(TAP_COOLDOWN_MS, 160);
  assert.equal(isTapAllowed(1_000, 1_159), false);
  assert.equal(isTapAllowed(1_000, 1_160), true);
  assert.equal(isTapAllowed(1_000, 1_161), true);
});

test("tap cooldown rejects a backwards clock and accepts legacy saves without a timestamp", () => {
  assert.equal(isTapAllowed(2_000, 1_999), false);
  assert.equal(isTapAllowed(undefined, 1_000), true);
  assert.equal(isTapAllowed(Number.NaN, 1_000), true);
  assert.equal(isTapAllowed(0, 0), false);
});

test("tap cooldown rejects invalid current timestamps", () => {
  for (const timestamp of [undefined, Number.NaN, Infinity, -1, "invalid"]) {
    assert.equal(isTapAllowed(0, timestamp), false);
  }
});
