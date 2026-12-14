import test from "node:test";
import assert from "node:assert/strict";
import { ACHIEVEMENTS, getAchievementProgress } from "../achievements.mjs";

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
  assert.equal(getAchievementProgress({ lifetime: targetLifetime }, "magnate").unlocked, true);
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
});

test("invalid metrics are safely treated as zero", () => {
  assert.equal(getAchievementProgress({ businesses: { kiosk: "not-a-number" } }, "owner").current, 0);
  assert.equal(getAchievementProgress({}, "magnate").current, 1);
  assert.equal(getAchievementProgress({}, "missing"), null);
});
