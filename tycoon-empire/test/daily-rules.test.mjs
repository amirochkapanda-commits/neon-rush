import test from "node:test";
import assert from "node:assert/strict";
import { getDailyReward, getDailyStreak, getTodayElapsedMs, isUtcDateKey, utcDate } from "../daily-rules.mjs";

test("UTC date keys change exactly at UTC midnight, independent of local timezone", () => {
  assert.equal(utcDate(Date.parse("2026-12-14T23:59:59.999Z")), "2026-12-14");
  assert.equal(utcDate(Date.parse("2026-12-15T00:00:00.000Z")), "2026-12-15");
  assert.equal(isUtcDateKey("2026-02-28"), true);
  assert.equal(isUtcDateKey("2026-02-30"), false);
  assert.equal(isUtcDateKey("14-12-2026"), false);
});

test("daily streak advances only across consecutive UTC dates", () => {
  const dayOne = Date.parse("2026-12-14T23:59:00Z");
  const dayTwo = Date.parse("2026-12-15T00:01:00Z");
  const dayThree = Date.parse("2026-12-16T12:00:00Z");
  assert.equal(getDailyStreak(null, 0, dayOne), 1);
  assert.equal(getDailyStreak("2026-12-14", 1, dayTwo), 2);
  assert.equal(getDailyStreak("2026-12-14", 1, dayThree), 1);
});

test("same-day retry does not increase streak and streak has a safe cap", () => {
  const now = Date.parse("2026-12-14T12:00:00Z");
  assert.equal(getDailyStreak("2026-12-14", 4, now), 4);
  assert.equal(getDailyStreak("2026-12-13", 365, now), 365);
  assert.equal(getDailyStreak("2026-12-13", -5, now), 1);
});

test("daily reward follows the published 75-to-200 coin progression", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map(getDailyReward), [75, 100, 125, 150, 175, 200, 200]);
  assert.equal(getDailyReward(999), 200);
});

test("offline daily progress includes only income earned after the current UTC midnight", () => {
  const now = Date.parse("2026-12-15T02:00:00.000Z");
  const elapsed = 6 * 60 * 60 * 1000;
  assert.equal(getTodayElapsedMs(now, elapsed), 2 * 60 * 60 * 1000);
  assert.equal(getTodayElapsedMs(now, 30 * 60 * 1000), 30 * 60 * 1000);
  assert.equal(getTodayElapsedMs(now, -1), 0);
  assert.equal(getTodayElapsedMs(Number.NaN, elapsed), 0);
});
