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
  assert.equal(candidates[0].paybackSeconds, candidates[0].cost / candidates[0].gainPerSecond * (24 / 5));
});

test("after three kiosks their first upgrade is better than a fourth kiosk or the market", () => {
  const candidates = rank({ level: 2, businesses: { kiosk: 3 }, upgrades: {} });
  assert.equal(candidates[0].type, "upgrade");
  assert.equal(candidates[0].id, "kiosk");
  assert.equal(candidates[1].id, "market");
  assert.ok(candidates[0].paybackSeconds < candidates[1].paybackSeconds);
  assert.ok(candidates[1].paybackSeconds < candidates.find(item => item.type === "buy" && item.id === "kiosk").paybackSeconds);
});

test("real server economy ranks early investments and matches every candidate to the authoritative action result", () => {
  const timestamp = Date.UTC(2026, 11, 28, 12);
  const early = createInitialState(timestamp);
  early.lifetime = 100;
  early.coins = 1_000_000;
  early.businesses.kiosk = 3;
  const level = calculatePlayerLevel(early.lifetime);
  assert.equal(level, 2);

  const earlyCandidates = rankInvestmentCandidates(BUSINESS_CATALOG, {
    level,
    businesses: early.businesses,
    upgrades: early.upgrades,
    referralCount: 0,
    purchaseCost: item => businessCost(early, item),
    upgradeCost: item => businessUpgradeCost(early, item),
    incomeFor: (businesses, upgrades) => passiveIncomePerSecond({
      ...early, businesses, upgrades
    })
  });

  assert.deepEqual(earlyCandidates.slice(0, 3).map(item => [item.type, item.id]), [
    ["upgrade", "kiosk"],
    ["buy", "market"],
    ["buy", "kiosk"]
  ]);
  assert.ok(earlyCandidates[0].paybackSeconds < earlyCandidates[1].paybackSeconds);
  assert.ok(earlyCandidates[1].paybackSeconds < earlyCandidates[2].paybackSeconds);

  const mature = createInitialState(timestamp);
  mature.lifetime = 4_000_000;
  mature.coins = 1_000_000_000;
  for (const item of BUSINESS_CATALOG) mature.businesses[item.id] = 1;
  mature.businesses.kiosk = 3;
  mature.businesses.market = 2;
  mature.research.automation = 2;
  mature.research.marketing = 1;
  mature.research.logistics = 2;

  for (const [state, referralCount] of [[early, 0], [mature, 10]]) {
    const candidates = rankInvestmentCandidates(BUSINESS_CATALOG, {
      level: calculatePlayerLevel(state.lifetime),
      businesses: state.businesses,
      upgrades: state.upgrades,
      referralCount,
      purchaseCost: item => businessCost(state, item),
      upgradeCost: item => businessUpgradeCost(state, item),
      incomeFor: (businesses, upgrades) => passiveIncomePerSecond({
        ...state, businesses, upgrades
      })
    });

    assert.ok(candidates.length > 0);
    for (const candidate of candidates) {
      const action = { type: candidate.type, id: candidate.id };
      const applied = applyGameAction(state, action, timestamp, { referralCount });
      const actualGain = passiveIncomePerSecond(applied.state) - passiveIncomePerSecond(state);
      assert.equal(applied.result.price, candidate.cost,
        candidate.type + " " + candidate.id + " must use the server's actual price");
      assert.ok(Math.abs(candidate.gainPerSecond - actualGain) < 1e-12,
        candidate.type + " " + candidate.id + " must use the authoritative server income delta");
    }
  }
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

test("payback estimates respect the daily income accrual window", () => {
  const fullDay = rankInvestmentCandidates(catalog, {
    level: 1, businesses: { kiosk: 1 }, upgrades: {},
    purchaseCost: () => 100, upgradeCost: () => 100,
    incomeFor: businesses => (businesses.kiosk ?? 0)
  });
  const limited = rankInvestmentCandidates(catalog, {
    level: 1, businesses: { kiosk: 1 }, upgrades: {},
    purchaseCost: () => 100, upgradeCost: () => 100,
    incomeFor: businesses => (businesses.kiosk ?? 0),
    accrualHoursPerDay: 24
  });
  assert.equal(fullDay[0].paybackSeconds, limited[0].paybackSeconds * (24 / 5));
  assert.deepEqual(rankInvestmentCandidates(catalog, {
    level: 1, businesses: {}, upgrades: {},
    purchaseCost: () => 1, upgradeCost: () => 1, incomeFor: () => 1,
    accrualHoursPerDay: 0
  }), []);
});

test("invalid inputs and unavailable income candidates fail closed", () => {
  assert.deepEqual(rankInvestmentCandidates(null, {}), []);
  assert.deepEqual(rankInvestmentCandidates(catalog, { level: 1, businesses: {}, incomeFor: () => 0 }), []);
  assert.deepEqual(rank({ level: "bad", businesses: {}, referralCount: "bad" }), []);
});
