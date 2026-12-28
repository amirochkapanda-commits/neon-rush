import test from "node:test";
import assert from "node:assert/strict";
import { findNextAvailableBusiness, rankInvestmentCandidates } from "../progression-goals.mjs";
import { businessCost, businessUpgradeCost } from "../business-economy.mjs";
import { BUSINESS_CATALOG } from "../game-catalog.mjs";
import { calculatePlayerLevel } from "../achievements.mjs";
import { applyGameAction, createInitialState, passiveIncomePerSecond } from "../../tycoon-api/game.mjs";

const catalog = [
  { id: "kiosk", base: 20, incomePerHour: 6, unlock: 1 },
  { id: "market", base: 75, incomePerHour: 8, unlock: 2 },
  { id: "factory", base: 3600, incomePerHour: 380, unlock: 5 },
  { id: "partner", base: 75, incomePerHour: 10.1, unlock: 1, referralRequired: 3 },
  { id: "global", base: 3500, incomePerHour: 422, unlock: 1, referralRequired: 5 }
];

function rank({ level, businesses = {}, upgrades = {}, referralCount = 0 }) {
  const state = { businesses, upgrades };
  return rankInvestmentCandidates(catalog, {
    level, businesses, upgrades, referralCount,
    purchaseCost: item => businessCost(state, item),
    upgradeCost: item => businessUpgradeCost(state, item),
    incomeFor: (owned, tiers) => catalog.reduce((sum, item) =>
      sum + (owned[item.id] ?? 0) * item.incomePerHour / 3600 * (1 + (tiers[item.id] ?? 0) * 0.35), 0)
  });
}

test("legacy lookup still honours level and verified-referral requirements", () => {
  assert.equal(findNextAvailableBusiness(catalog, { level: 1, businesses: {}, referralCount: 0 }).id, "kiosk");
  assert.equal(findNextAvailableBusiness(catalog, { level: 5, businesses: { kiosk: 1 }, referralCount: 0 }).id, "market");
  assert.equal(findNextAvailableBusiness(catalog.slice(3), { level: 20, businesses: {}, referralCount: 2 }), null);
  assert.equal(findNextAvailableBusiness(catalog.slice(3), { level: 20, businesses: {}, referralCount: 3 }).id, "partner");
});

test("the next step compares copies and upgrades instead of picking the first unopened business", () => {
  const candidates = rank({ level: 1, businesses: { kiosk: 1 }, upgrades: {} });
  assert.equal(candidates[0].type, "buy");
  assert.equal(candidates[0].id, "kiosk");
  assert.ok(candidates[0].paybackSeconds > 0);
});

test("after three kiosks their first upgrade is better than a fourth kiosk or the market", () => {
  const candidates = rank({ level: 2, businesses: { kiosk: 3 }, upgrades: {} });
  assert.equal(candidates[0].type, "upgrade");
  assert.equal(candidates[0].id, "kiosk");
  assert.equal(candidates[1].id, "market");
  assert.ok(candidates[0].paybackSeconds < candidates[1].paybackSeconds);
  assert.ok(candidates[1].paybackSeconds < candidates.find(item => item.type === "buy" && item.id === "kiosk").paybackSeconds);
});

test("real server economy ranks three-kiosk upgrade ahead of a fourth kiosk and verifies marginal income", () => {
  const timestamp = Date.UTC(2026, 11, 28, 12);
  const state = createInitialState(timestamp);
  state.lifetime = 100;
  state.coins = 1_000;
  state.businesses.kiosk = 3;
  const level = calculatePlayerLevel(state.lifetime);
  assert.equal(level, 2);

  const candidates = rankInvestmentCandidates(BUSINESS_CATALOG, {
    level,
    businesses: state.businesses,
    upgrades: state.upgrades,
    referralCount: 0,
    purchaseCost: item => businessCost(state, item),
    upgradeCost: item => businessUpgradeCost(state, item),
    incomeFor: (businesses, upgrades) => passiveIncomePerSecond({
      ...state, businesses, upgrades
    })
  });

  assert.deepEqual(candidates.slice(0, 3).map(item => [item.type, item.id]), [
    ["upgrade", "kiosk"],
    ["buy", "market"],
    ["buy", "kiosk"]
  ]);

  for (const candidate of candidates.slice(0, 3)) {
    const action = { type: candidate.type, id: candidate.id };
    const applied = applyGameAction(state, action, timestamp, { referralCount: 0 });
    const actualGain = passiveIncomePerSecond(applied.state) - passiveIncomePerSecond(state);
    assert.ok(Math.abs(candidate.gainPerSecond - actualGain) < 1e-12,
      candidate.type + " " + candidate.id + " must use the authoritative server income delta");
  }

  assert.ok(candidates[0].paybackSeconds < candidates[1].paybackSeconds);
  assert.ok(candidates[1].paybackSeconds < candidates[2].paybackSeconds);
});

test("referral enterprises are excluded until their verified invitation gate is met", () => {
  const locked = rank({ level: 20, businesses: { kiosk: 3 }, referralCount: 2 });
  assert.equal(locked.some(item => item.id === "partner" || item.id === "global"), false);
  const partnerOpen = rank({ level: 20, businesses: { kiosk: 3 }, referralCount: 3 });
  assert.equal(partnerOpen.some(item => item.id === "partner"), true);
  assert.equal(partnerOpen.some(item => item.id === "global"), false);
  const globalOpen = rank({ level: 20, businesses: { kiosk: 3 }, referralCount: 5 });
  assert.equal(globalOpen.some(item => item.id === "global"), true);
});

test("invalid inputs and unavailable income candidates fail closed", () => {
  assert.deepEqual(rankInvestmentCandidates(null, {}), []);
  assert.deepEqual(rankInvestmentCandidates(catalog, { level: 1, businesses: {}, incomeFor: () => 0 }), []);
  assert.deepEqual(rank({ level: "bad", businesses: {}, referralCount: "bad" }), []);
});
