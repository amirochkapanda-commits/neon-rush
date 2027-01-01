import test from "node:test";
import assert from "node:assert/strict";
import {
  createInitialState,
  applyGameAction,
  accrueOffline,
  energyRegenerationPerSecond,
  passiveIncomePerSecond,
  tapReward,
  levelFromLifetime,
  BUSINESS_CATALOG,
  RESEARCH_CATALOG
} from "../game.mjs";
import { ACHIEVEMENTS, getAchievementProgress } from "../../tycoon-empire/achievements.mjs";
import { OFFLINE_CAP_HOURS } from "../../tycoon-empire/offline-rules.mjs";
import { businessUpgradeCost, researchCost } from "../../tycoon-empire/business-economy.mjs";
import { calculateProductionChains } from "../../tycoon-empire/production-chains.mjs";
import { calculateBusinessSynergies } from "../../tycoon-empire/business-synergies.mjs";
import { canChooseBusinessDoctrine, businessDoctrineMultiplier } from "../../tycoon-empire/business-doctrines.mjs";

const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_MS = 3 * 60 * 1000;
const START = Date.parse("2026-01-01T12:00:00.000Z");
const LEVEL_MILESTONES = [2, 3, 5, 7, 10, 13];

function safelyApply(state, action, timestamp, referralCount) {
  try {
    return applyGameAction(state, action, timestamp, { referralCount }).state;
  } catch {
    return null;
  }
}

function applyClaims(state, timestamp, referralCount) {
  for (const id of ["claim_daily", "claim_quest:tap10", "claim_quest:earn500"]) {
    const [type, questId] = id.split(":");
    const action = type === "claim_daily" ? { type } : { type, id: questId };
    state = safelyApply(state, action, timestamp, referralCount) ?? state;
  }
  return state;
}

function applyAchievements(state, timestamp, referralCount) {
  for (const achievement of ACHIEVEMENTS) {
    if (state.achievementClaims[achievement.id]) continue;
    if (!getAchievementProgress(state, achievement.id)?.unlocked) continue;
    state = safelyApply(state, { type: "claim_achievement", id: achievement.id }, timestamp, referralCount) ?? state;
  }
  return state;
}

function bestDoctrine(state, timestamp, referralCount) {
  if (state.doctrine) return state;
  const before = passiveIncomePerSecond(state);
  let best = null;
  for (const id of ["consumer", "industrial", "innovation"]) {
    const candidate = safelyApply(state, { type: "choose_doctrine", id }, timestamp, referralCount);
    if (!candidate) continue;
    const gain = passiveIncomePerSecond(candidate) - before;
    if (gain > (best?.gain ?? 0)) best = { state: candidate, gain };
  }
  return best?.state ?? state;
}

function investmentCandidates(state, timestamp, referralCount, tapsPerDay) {
  const beforePassive = passiveIncomePerSecond(state);
  const beforeTap = tapReward(state);
  const candidates = [];

  const actions = [
    ...BUSINESS_CATALOG.map(item => ({ type: "buy", id: item.id })),
    ...BUSINESS_CATALOG.filter(item => (state.businesses[item.id] ?? 0) > 0 && (state.upgrades[item.id] ?? 0) < 5)
      .map(item => ({ type: "upgrade", id: item.id })),
    ...RESEARCH_CATALOG.filter(item => item.id !== "power" && (state.research[item.id] ?? 0) < item.max)
      .map(item => ({ type: "research", id: item.id }))
  ];

  for (const action of actions) {
    const next = safelyApply(state, action, timestamp, referralCount);
    if (!next) continue;
    const cost = Math.max(0, state.coins - next.coins);
    const passiveGain = Math.max(0, passiveIncomePerSecond(next) - beforePassive);
    const tapGain = Math.max(0, tapReward(next) - beforeTap);
    const dailyBenefit = passiveGain * OFFLINE_CAP_HOURS * 3600 + tapGain * tapsPerDay;
    if (cost <= 0 || dailyBenefit <= 0) continue;
    const paybackDays = cost / dailyBenefit;
    if (Number.isFinite(paybackDays) && paybackDays > 0) {
      candidates.push({ action, state: next, cost, dailyBenefit, paybackDays });
    }
  }
  return candidates;
}

function invest(state, timestamp, referralCount, tapsPerDay, maxPurchases = 100) {
  let purchases = 0;
  state = bestDoctrine(state, timestamp, referralCount);
  while (purchases < maxPurchases) {
    const candidates = investmentCandidates(state, timestamp, referralCount, tapsPerDay);
    const best = candidates
      .filter(candidate => candidate.cost <= state.coins)
      .sort((a, b) => a.paybackDays - b.paybackDays)[0];
    if (!best) break;
    state = best.state;
    purchases += 1;
  }
  return { state, purchases };
}

function simulatePlayer({ name, tapsPerDay, referralCount, days = 14 }) {
  let state = createInitialState(START);
  const history = [];
  const firstReached = Object.fromEntries(LEVEL_MILESTONES.map(level => [level, null]));
  let previousLevel = 1;

  for (let day = 0; day < days; day += 1) {
    const dayStart = START + day * DAY_MS;
    for (let tap = 0; tap < tapsPerDay; tap += 1) {
      const timestamp = dayStart + Math.floor((tap + 1) * SESSION_MS / tapsPerDay);
      state = applyGameAction(state, { type: "tap" }, timestamp, { referralCount }).state;
    }

    const sessionEnd = dayStart + SESSION_MS;
    state = applyClaims(state, sessionEnd, referralCount);
    // Model a short daily play session: the player can make at most five
    // investment actions (businesses, upgrades or research) across the day.
    let investmentBudget = 5;
    let investment = invest(state, sessionEnd, referralCount, tapsPerDay, investmentBudget);
    state = investment.state;
    investmentBudget -= investment.purchases;

    for (const questId of ["buy3", "upgrade1"]) {
      const completed = questId === "buy3" ? state.daily.buys >= 3 : state.daily.upgrades >= 1;
      if (completed && !state.daily.quests[questId]) {
        state = safelyApply(state, { type: "claim_quest", id: questId }, sessionEnd, referralCount) ?? state;
      }
    }
    investment = invest(state, sessionEnd, referralCount, tapsPerDay, investmentBudget);
    state = investment.state;
    investmentBudget -= investment.purchases;

    state = applyAchievements(state, sessionEnd, referralCount);
    investment = invest(state, sessionEnd, referralCount, tapsPerDay, investmentBudget);
    state = investment.state;

    const level = levelFromLifetime(state.lifetime);
    assert.ok(level >= previousLevel, name + " level must never decrease");
    previousLevel = level;
    for (const milestone of LEVEL_MILESTONES) {
      if (firstReached[milestone] === null && level >= milestone) firstReached[milestone] = day + 1;
    }

    const passive = passiveIncomePerSecond(state);
    assert.ok(Number.isFinite(passive) && passive >= 0, name + " passive income must remain finite");
    assert.ok(Number.isFinite(state.coins) && state.coins >= 0, name + " balance must remain valid");
    history.push({
      day: day + 1,
      level,
      lifetime: Math.round(state.lifetime),
      coins: Math.round(state.coins),
      passivePerSecond: Number(passive.toFixed(3)),
      businesses: Object.values(state.businesses).reduce((sum, count) => sum + count, 0),
      businessTypes: Object.values(state.businesses).filter(count => count > 0).length,
      research: Object.values(state.research).reduce((sum, level) => sum + level, 0),
      upgrades: Object.values(state.upgrades).reduce((sum, level) => sum + level, 0)
    });
  }

  return {
    name,
    tapsPerDay,
    referralCount,
    firstReached,
    final: history.at(-1),
    history
  };
}

test("every business upgrade tier matches authoritative price and passive-income delta", () => {
  const timestamp = START + 10 * DAY_MS;
  const referralCount = 10;
  for (const item of BUSINESS_CATALOG) {
    for (const owned of [1, 3, 10]) {
      for (let tier = 0; tier < 5; tier += 1) {
        const state = createInitialState(timestamp);
        state.lifetime = 10_000_000;
        state.coins = Number.MAX_SAFE_INTEGER;
        state.businesses[item.id] = owned;
        state.upgrades[item.id] = tier;
        const before = passiveIncomePerSecond(state);
        const expectedPrice = businessUpgradeCost(state, item);
        const applied = applyGameAction(state, { type: "upgrade", id: item.id }, timestamp, { referralCount });
        const actualGain = passiveIncomePerSecond(applied.state) - before;
        assert.equal(applied.result.price, expectedPrice, item.id + " tier " + (tier + 1) + " price");
        assert.ok(Number.isFinite(actualGain) && actualGain > 0,
          item.id + " tier " + (tier + 1) + " must increase passive income");
        assert.equal(applied.state.upgrades[item.id], tier + 1);
      }
    }
  }
});

test("every research level matches server pricing and applies its documented state change", () => {
  const timestamp = START + 10 * DAY_MS;
  for (const item of RESEARCH_CATALOG) {
    for (let tier = 0; tier < item.max; tier += 1) {
      const state = createInitialState(timestamp);
      state.lifetime = 10_000_000;
      state.coins = Number.MAX_SAFE_INTEGER;
      state.businesses.kiosk = 5;
      state.businesses.market = 2;
      state.research[item.id] = tier;
      const beforeTap = tapReward(state);
      const beforeEnergy = energyRegenerationPerSecond(state);
      const beforePassive = passiveIncomePerSecond(state);
      const expectedPrice = researchCost(state, item);
      const applied = applyGameAction(state, { type: "research", id: item.id }, timestamp, { referralCount: 10 });
      assert.equal(applied.result.price, expectedPrice, item.id + " tier " + (tier + 1) + " price");
      assert.equal(applied.state.research[item.id], tier + 1);
      if (item.id === "marketing") assert.equal(tapReward(applied.state), beforeTap + 1);
      if (item.id === "power") {
        assert.ok(Math.abs(energyRegenerationPerSecond(applied.state) - (beforeEnergy + 0.1)) < 1e-12);
      }
      if (item.id === "automation") {
        assert.ok(passiveIncomePerSecond(applied.state) > beforePassive,
          "automation must increase passive income");
      }
    }
  }
});

test("logistics research increases chain coverage without exceeding full coverage", () => {
  const businesses = { market: 1, restaurant: 5, workshop: 1, factory: 5, tech: 1, tower: 4, kiosk: 1, space: 0 };
  const coverage = [0, 1, 2, 3].map(logistics => {
    const result = calculateProductionChains(businesses, { logistics });
    return result.items.map(item => item.coverage);
  });
  for (let tier = 1; tier < coverage.length; tier += 1) {
    for (let chain = 0; chain < coverage[tier].length; chain += 1) {
      assert.ok(coverage[tier][chain] >= coverage[tier - 1][chain],
        "logistics must not reduce any production-chain coverage");
      assert.ok(coverage[tier][chain] <= 1,
        "production-chain coverage must never exceed 100%");
    }
  }
  assert.ok(coverage[3][0] > coverage[0][0]);
  assert.ok(coverage[3][1] > coverage[0][1]);
  assert.ok(coverage[3][2] > coverage[0][2]);
});

test("corporate doctrine eligibility and multipliers are limited to supported businesses", () => {
  const state = createInitialState(START);
  state.lifetime = 100_000;
  state.businesses.kiosk = 1;
  assert.equal(canChooseBusinessDoctrine("consumer", state.businesses, levelFromLifetime(state.lifetime)), true);
  assert.equal(canChooseBusinessDoctrine("industrial", state.businesses, levelFromLifetime(state.lifetime)), false);
  assert.equal(canChooseBusinessDoctrine("consumer", state.businesses, 4), false);
  assert.ok(Math.abs(businessDoctrineMultiplier("consumer", "kiosk") - 1.14) < 1e-12);
  assert.ok(Math.abs(businessDoctrineMultiplier("consumer", "market") - 1.14) < 1e-12);
  assert.equal(businessDoctrineMultiplier("consumer", "factory"), 1);
  assert.equal(businessDoctrineMultiplier("unknown", "kiosk"), 1);

  const applied = applyGameAction(state, { type: "choose_doctrine", id: "consumer" }, START, { referralCount: 0 });
  assert.equal(applied.state.doctrine, "consumer");
  assert.throws(
    () => applyGameAction(state, { type: "choose_doctrine", id: "industrial" }, START, { referralCount: 0 }),
    error => error?.code === "DOCTRINE_REQUIREMENT"
  );
});

test("business synergies stay within their declared caps", () => {
  const allBusinesses = Object.fromEntries(BUSINESS_CATALOG.map(item => [item.id, 1]));
  const result = calculateBusinessSynergies(allBusinesses);
  for (const synergy of result.items) {
    assert.ok(synergy.bonusPercent <= (synergy.id === "commerce" ? 8 :
      synergy.id === "production" ? 6 : synergy.id === "innovation" ? 8 : 3));
    assert.ok(synergy.bonusPercent >= 0);
  }
  assert.equal(result.items.find(item => item.id === "commerce").bonusPercent, 8);
  assert.equal(result.items.find(item => item.id === "production").bonusPercent, 6);
  assert.equal(result.items.find(item => item.id === "innovation").bonusPercent, 8);
  assert.equal(result.items.find(item => item.id === "referral-network").bonusPercent, 3);
});

test("offline income is capped consistently at five hours, including long absences", () => {
  const start = START;
  const state = createInitialState(start);
  state.businesses.kiosk = 3;
  state.businesses.market = 2;
  const fiveHours = accrueOffline(state, start + 5 * 60 * 60 * 1000);
  const fullDay = accrueOffline(state, start + DAY_MS);
  assert.equal(OFFLINE_CAP_HOURS, 5);
  assert.equal(fiveHours.elapsedMs, 5 * 60 * 60 * 1000);
  assert.equal(fullDay.elapsedMs, fiveHours.elapsedMs);
  assert.equal(fullDay.earned, fiveHours.earned);
});

test("30-day and 60-day progression remains finite, monotonic and referral-bounded", () => {
  const scenarios = [
    simulatePlayer({ name: "30-day-casual", tapsPerDay: 180, referralCount: 0, days: 30 }),
    simulatePlayer({ name: "60-day-casual", tapsPerDay: 180, referralCount: 0, days: 60 }),
    simulatePlayer({ name: "60-day-active", tapsPerDay: 360, referralCount: 0, days: 60 }),
    simulatePlayer({ name: "60-day-referral", tapsPerDay: 180, referralCount: 10, days: 60 })
  ];

  for (const scenario of scenarios) {
    assert.equal(scenario.history.length, scenario.name.startsWith("30-") ? 30 : 60);
    assert.ok(scenario.final.level >= 1);
    assert.ok(Number.isFinite(scenario.final.lifetime) && scenario.final.lifetime >= 0);
    assert.ok(Number.isFinite(scenario.final.coins) && scenario.final.coins >= 0);
    assert.ok(Number.isFinite(scenario.final.passivePerSecond) && scenario.final.passivePerSecond >= 0);
    for (let index = 1; index < scenario.history.length; index += 1) {
      assert.ok(scenario.history[index].level >= scenario.history[index - 1].level,
        scenario.name + " level must never move backwards");
    }
  }

  const casual30 = scenarios.find(scenario => scenario.name === "30-day-casual");
  const casual60 = scenarios.find(scenario => scenario.name === "60-day-casual");
  const active60 = scenarios.find(scenario => scenario.name === "60-day-active");
  const referral60 = scenarios.find(scenario => scenario.name === "60-day-referral");
  assert.ok(casual60.final.lifetime >= casual30.final.lifetime,
    "60-day progress must not be below the same 30-day profile");
  assert.ok(active60.final.lifetime >= casual60.final.lifetime,
    "more legitimate daily taps must not reduce 60-day earnings");
  assert.ok(referral60.final.lifetime <= casual60.final.lifetime * 1.5,
    "referrals must not create an uncontrolled 60-day earnings advantage");

  console.log("[economy-audit-30-60] " + JSON.stringify(scenarios.map(({ name, final, firstReached }) => ({
    name, firstReached, final
  }))));
});

test("90-day economy audit covers casual, active and referral progression without runaway advantages", () => {
  const scenarios = [
    simulatePlayer({ name: "90-day-casual", tapsPerDay: 180, referralCount: 0, days: 90 }),
    simulatePlayer({ name: "90-day-active", tapsPerDay: 360, referralCount: 0, days: 90 }),
    simulatePlayer({ name: "90-day-referral", tapsPerDay: 180, referralCount: 10, days: 90 })
  ];

  for (const scenario of scenarios) {
    assert.equal(scenario.history.length, 90);
    assert.ok(scenario.final.level >= 1);
    assert.ok(Number.isFinite(scenario.final.lifetime) && scenario.final.lifetime >= 0);
    assert.ok(Number.isFinite(scenario.final.coins) && scenario.final.coins >= 0);
    assert.ok(Number.isFinite(scenario.final.passivePerSecond) && scenario.final.passivePerSecond >= 0);
    assert.ok(scenario.final.businesses >= 0);
    assert.ok(scenario.final.research >= 0);
    for (let index = 1; index < scenario.history.length; index += 1) {
      assert.ok(scenario.history[index].level >= scenario.history[index - 1].level,
        scenario.name + " level must never move backwards");
      assert.ok(scenario.history[index].lifetime >= scenario.history[index - 1].lifetime,
        scenario.name + " lifetime earnings must never move backwards");
    }
  }

  const casual = scenarios.find(scenario => scenario.name === "90-day-casual");
  const active = scenarios.find(scenario => scenario.name === "90-day-active");
  const referral = scenarios.find(scenario => scenario.name === "90-day-referral");
  assert.ok(active.final.lifetime >= casual.final.lifetime,
    "higher legitimate activity must not reduce 90-day earnings");
  assert.ok(referral.final.lifetime <= casual.final.lifetime * 1.5,
    "referrals must not create an uncontrolled 90-day lifetime advantage");
  assert.ok(referral.final.passivePerSecond <= casual.final.passivePerSecond * 1.5,
    "referrals must not create an uncontrolled 90-day passive-income advantage");

  console.log("[economy-audit-90-day] " + JSON.stringify(scenarios.map(({ name, firstReached, final, history }) => ({
    name, firstReached,
    checkpoints: history.filter(day => [1, 7, 14, 30, 60, 90].includes(day.day)),
    final
  }))));
});

test("14-day economy audit simulates short daily sessions against authoritative game actions", () => {
  const scenarios = [
    simulatePlayer({ name: "casual-no-referrals", tapsPerDay: 180, referralCount: 0 }),
    simulatePlayer({ name: "active-no-referrals", tapsPerDay: 360, referralCount: 0 }),
    simulatePlayer({ name: "casual-five-referrals", tapsPerDay: 180, referralCount: 5 }),
    simulatePlayer({ name: "casual-ten-referrals", tapsPerDay: 180, referralCount: 10 })
  ];

  for (const scenario of scenarios) {
    assert.equal(scenario.history.length, 14);
    assert.ok(scenario.final.level >= 1);
    assert.ok(scenario.final.passivePerSecond >= 0);
    assert.ok(scenario.final.businesses >= 0);
  }

  console.log("[economy-audit] " + JSON.stringify(scenarios.map(({ name, tapsPerDay, referralCount, firstReached, final, history }) => ({
    name, tapsPerDay, referralCount, firstReached, checkpoints: history.filter(day => [1, 2, 3, 4, 5, 7, 10, 14].includes(day.day)), final
  }))));

  // This is a diagnostic baseline, not a balance promise: a real player may
  // make less efficient purchases or miss days. The test only protects the
  // simulation contract and ensures the real server rules remain executable.
  assert.ok(scenarios.some(scenario => scenario.final.lifetime > 100));
  const baseline = scenarios.find(scenario => scenario.name === "casual-no-referrals");
  const fiveReferrals = scenarios.find(scenario => scenario.name === "casual-five-referrals");
  const tenReferrals = scenarios.find(scenario => scenario.name === "casual-ten-referrals");
  assert.ok(fiveReferrals.final.lifetime <= baseline.final.lifetime * 1.5,
    "five referrals must not increase 14-day lifetime earnings by more than 50%");
  assert.ok(tenReferrals.final.lifetime <= baseline.final.lifetime * 1.5,
    "ten referrals must not increase 14-day lifetime earnings by more than 50%");
  assert.ok(tenReferrals.final.passivePerSecond <= baseline.final.passivePerSecond * 1.5,
    "ten referrals must not increase 14-day passive income by more than 50%");
});
