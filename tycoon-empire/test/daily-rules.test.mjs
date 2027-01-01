import test from "node:test";
import assert from "node:assert/strict";
import { getDailyReward, getDailyRewardInfo, getDailyStreak, getTodayElapsedMs, isUtcDateKey, sanitizeSavedTimestamp, utcDate } from "../daily-rules.mjs";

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

test("daily reward repeats a seven-day cycle and adds 14- and 30-day milestones", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map(getDailyReward), [10, 13, 16, 19, 22, 25, 25]);
  assert.deepEqual([8, 9, 10, 11, 12, 13, 14].map(getDailyReward), [10, 13, 16, 19, 22, 25, 55]);
  assert.equal(getDailyReward(15), 10);
  assert.equal(getDailyReward(30), 73);
  assert.equal(getDailyReward(31), 16);
  assert.equal(getDailyReward(999), 22);
  assert.equal(getDailyReward(1001), 25);
});

test("daily reward info exposes only the intended milestone bonus", () => {
  const day14 = getDailyRewardInfo(14);
  assert.deepEqual(day14, { streak: 14, cycleDay: 7, baseReward: 25, milestoneBonus: 30, reward: 55 });
  const day30 = getDailyRewardInfo(30);
  assert.deepEqual(day30, { streak: 30, cycleDay: 2, baseReward: 13, milestoneBonus: 60, reward: 73 });
  assert.equal(getDailyRewardInfo(15).milestoneBonus, 0);
});

test("offline daily progress includes only income earned after the current UTC midnight", () => {
  const now = Date.parse("2026-12-15T02:00:00.000Z");
  const elapsed = 6 * 60 * 60 * 1000;
  assert.equal(getTodayElapsedMs(now, elapsed), 2 * 60 * 60 * 1000);
  assert.equal(getTodayElapsedMs(now, 30 * 60 * 1000), 30 * 60 * 1000);
  assert.equal(getTodayElapsedMs(now, -1), 0);
  assert.equal(getTodayElapsedMs(Number.NaN, elapsed), 0);
});


import { calculatePassiveAccrual } from "../passive-accrual.mjs";

test("active income catches up after throttled background timers instead of dropping elapsed time", () => {
  const lastAt = Date.parse("2026-12-14T10:00:00.000Z");
  const now = Date.parse("2026-12-14T11:00:00.000Z");
  const result = calculatePassiveAccrual(2, now, lastAt, 14);
  assert.equal(result.elapsedMs, 60 * 60 * 1000);
  assert.equal(result.earned, 7200);
  assert.equal(result.dailyEarned, 7200);
});

test("active income counts only the current UTC day's portion toward daily quests", () => {
  const lastAt = Date.parse("2026-12-14T22:00:00.000Z");
  const now = Date.parse("2026-12-15T02:00:00.000Z");
  const result = calculatePassiveAccrual(1, now, lastAt, 14);
  assert.equal(result.elapsedMs, 4 * 60 * 60 * 1000);
  assert.equal(result.earned, 14400);
  assert.equal(result.dailyEarned, 7200);
});

test("passive accrual respects the offline cap and ignores invalid or reversed time", () => {
  const now = Date.parse("2026-12-15T12:00:00.000Z");
  const capped = calculatePassiveAccrual(1, now, now - 20 * 60 * 60 * 1000, 8);
  assert.equal(capped.elapsedMs, 5 * 60 * 60 * 1000);
  assert.equal(capped.earned, 18000);
  const defaultCap = calculatePassiveAccrual(1, now, now - 12 * 60 * 60 * 1000);
  assert.equal(defaultCap.elapsedMs, 5 * 60 * 60 * 1000);
  assert.equal(defaultCap.earned, 18000);
  assert.equal(calculatePassiveAccrual(1, now, now + 1000).earned, 0);
  assert.equal(calculatePassiveAccrual(1, Number.NaN, now).earned, 0);
});


test("saved timestamps survive clock rollback instead of being clamped to now", () => {
  const now = Date.parse("2026-12-15T10:00:00.000Z");
  const savedFuture = now + 60 * 60 * 1000;
  assert.equal(sanitizeSavedTimestamp(savedFuture, now), savedFuture);
  assert.equal(sanitizeSavedTimestamp(String(savedFuture), now), savedFuture);
  assert.equal(sanitizeSavedTimestamp(0, now), now);
  assert.equal(sanitizeSavedTimestamp(-1, now), now);
  assert.equal(sanitizeSavedTimestamp(Number.NaN, now), now);
  assert.equal(sanitizeSavedTimestamp(now + 0.5, now), now);
  assert.equal(sanitizeSavedTimestamp(Number.MAX_SAFE_INTEGER + 1, now), now);
  assert.equal(sanitizeSavedTimestamp(8_640_000_000_000_000, now), 8_640_000_000_000_000);
  assert.equal(sanitizeSavedTimestamp(Number.MAX_SAFE_INTEGER, now), now);
  assert.equal(sanitizeSavedTimestamp(now + 0.5, Number.NaN), 0);
});

test("daily quest definitions are immutable and shared by stable identifiers", async () => {
  const { DAILY_QUESTS } = await import("../daily-rules.mjs");
  assert.deepEqual(DAILY_QUESTS.map(({ id, target, reward }) => ({ id, target, reward })), [
    { id: "tap10", target: 10, reward: 5 },
    { id: "buy3", target: 3, reward: 15 },
    { id: "upgrade1", target: 1, reward: 15 },
    { id: "earn500", target: 250, reward: 10 }
  ]);
  assert.equal(Object.isFrozen(DAILY_QUESTS), true);
  assert.ok(DAILY_QUESTS.every(Object.isFrozen));
});
