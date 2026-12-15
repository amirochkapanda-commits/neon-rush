import test from "node:test";
import assert from "node:assert/strict";
import { ACHIEVEMENTS, calculatePlayerLevel, getAchievementProgress, getPlayerLevelProgress } from "../achievements.mjs";

test("achievement catalog uses unique IDs and positive one-time rewards", () => {
  const ids = ACHIEVEMENTS.map(item => item.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ACHIEVEMENTS.every(item => Number.isSafeInteger(item.reward) && item.reward > 0));
});

test("lifetime and level achievements use the same level curve as the game", () => {
  assert.equal(getAchievementProgress({ lifetime: 100 }, "first").unlocked, true);
  assert.equal(getAchievementProgress({ lifetime: 9999 }, "million").unlocked, false);
  assert.equal(getAchievementProgress({ lifetime: 10000 }, "million").unlocked, true);
  const targetLifetime = 1000 * (10 ** (9 / 2.1) - 1);
  assert.equal(calculatePlayerLevel(targetLifetime), 10);
  assert.equal(getAchievementProgress({ lifetime: targetLifetime }, "magnate").unlocked, true);
  assert.equal(getAchievementProgress({ lifetime: targetLifetime - 1 }, "magnate").unlocked, false);
});

test("business, upgrade, portfolio and research achievements count the correct metrics", () => {
  const state = {
    lifetime: 0,
    businesses: { kiosk: 2, market: 1, factory: 1, tech: 1 },
    upgrades: { kiosk: 2, market: 1 },
    research: { marketing: 2, automation: 1 }
  };
  assert.equal(getAchievementProgress(state, "owner").unlocked, true);
  assert.equal(getAchievementProgress(state, "portfolio").unlocked, false);
  assert.equal(getAchievementProgress(state, "engineer").unlocked, true);
  assert.equal(getAchievementProgress(state, "researcher").unlocked, true);
  assert.equal(getAchievementProgress(state, "first-business").unlocked, true);
  assert.equal(getAchievementProgress(state, "first-upgrade").unlocked, true);
  assert.equal(getAchievementProgress(state, "first-research").unlocked, true);
  assert.equal(getAchievementProgress({ streak: 7 }, "week-streak").unlocked, true);
  assert.equal(getAchievementProgress({ streak: 6 }, "week-streak").unlocked, false);
});

test("player level calculation is finite and bounded for invalid or extreme values", () => {
  assert.equal(calculatePlayerLevel(-100), 1);
  assert.equal(calculatePlayerLevel("invalid"), 1);
  assert.ok(Number.isSafeInteger(calculatePlayerLevel(Number.MAX_SAFE_INTEGER)));
});

test("level progress uses the same level curve and stays within the current level interval", () => {
  const empty = getPlayerLevelProgress(0);
  assert.equal(empty.level, 1);
  assert.equal(empty.current, 0);
  assert.equal(empty.percent, 0);
  assert.ok(empty.required > 0);
  assert.equal(empty.remaining, empty.required);

  const halfway = getPlayerLevelProgress(empty.required / 2);
  assert.equal(halfway.level, 1);
  assert.ok(Math.abs(halfway.percent - 50) < 1e-8);
  assert.ok(halfway.remaining > 0);

  const levelTwoThreshold = 1000 * (10 ** (1 / 2.1) - 1);
  const justReached = getPlayerLevelProgress(levelTwoThreshold + 1);
  assert.equal(justReached.level, 2);
  assert.ok(justReached.percent >= 0 && justReached.percent < 1);
  assert.ok(justReached.remaining > 0);

  const invalid = getPlayerLevelProgress("not-a-number");
  assert.equal(invalid.level, 1);
  assert.equal(invalid.percent, 0);
  const extreme = getPlayerLevelProgress(Number.MAX_SAFE_INTEGER);
  assert.ok(extreme.percent >= 0 && extreme.percent <= 100);
});

test("invalid metrics are safely treated as zero", () => {
  assert.equal(getAchievementProgress({ businesses: { kiosk: "not-a-number" } }, "owner").current, 0);
  assert.equal(getAchievementProgress({}, "magnate").current, 1);
  assert.equal(getAchievementProgress({}, "missing"), null);
});
