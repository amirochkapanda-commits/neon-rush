import test from "node:test";
import assert from "node:assert/strict";
import { parseLeaderboardPeriod } from "../leaderboard-period.mjs";

test("defaults an omitted leaderboard period to weekly", () => {
  assert.equal(parseLeaderboardPeriod(new URLSearchParams()), "weekly");
});

test("accepts only the two supported leaderboard periods", () => {
  assert.equal(parseLeaderboardPeriod(new URLSearchParams("period=weekly")), "weekly");
  assert.equal(parseLeaderboardPeriod(new URLSearchParams("period=all-time")), "all-time");
});

test("rejects unknown, empty and duplicate leaderboard period parameters", () => {
  assert.equal(parseLeaderboardPeriod(new URLSearchParams("period=monthly")), null);
  assert.equal(parseLeaderboardPeriod(new URLSearchParams("period=")), null);
  assert.equal(parseLeaderboardPeriod(new URLSearchParams("period=weekly&period=all-time")), null);
  assert.equal(parseLeaderboardPeriod(new URLSearchParams("period=weekly&period=weekly")), null);
});

test("requires URLSearchParams-like input", () => {
  assert.throws(() => parseLeaderboardPeriod(null), TypeError);
});
