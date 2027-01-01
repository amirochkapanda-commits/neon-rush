import test from "node:test";
import assert from "node:assert/strict";
import {
  createInitialState, applyGameAction, passiveIncomePerSecond, accrueOffline, businessCost, businessUpgradeCost, researchCost, RESEARCH_CATALOG,
  businessRate, BUSINESS_CATALOG, GameError, offlineCapHours, sanitizeGameState, levelFromLifetime,
  ENERGY_CAPACITY, ENERGY_REGEN_PER_SECOND, ENERGY_REGEN_PER_POWER_LEVEL, TAP_ENERGY_COST, energyCapacity, energyRegenerationPerSecond, decodePersistedGameState, encodePersistedGameState, GAME_STATE_SCHEMA_VERSION, requiresReferralCount
} from "../game.mjs";
import { ACHIEVEMENTS, calculatePlayerLevel, getAchievementProgress } from "../../tycoon-empire/achievements.mjs";
import { MAX_DATE_TIMESTAMP, sanitizeSavedTimestamp } from "../../tycoon-empire/daily-rules.mjs";
import { getResourceMarketQuote } from "../../tycoon-empire/resource-market.mjs";

const at = value => Date.parse(value + "T12:00:00.000Z");

test("tap awards the server-calculated reward and updates counters", () => {
  const now = at("2026-12-14");
  const output = applyGameAction(createInitialState(now), { type: "tap" }, now + 1000);
  assert.equal(output.result.reward, 1);
  assert.equal(output.state.coins, 101);
  assert.equal(output.state.taps, 1);
  assert.equal(output.state.daily.taps, 1);
});

test("server accepts consecutive taps without a speed cooldown", () => {
  const now = at("2026-12-14");
  const once = applyGameAction(createInitialState(now), { type: "tap" }, now + 1000);
  const twice = applyGameAction(once.state, { type: "tap" }, now + 1000);
  const third = applyGameAction(twice.state, { type: "tap" }, now + 1001);
  assert.equal(third.state.taps, 3);
  assert.equal(third.state.coins, 103);
});

test("all game prices remain finite safe integers at extreme progression", () => {
  const state = createInitialState(at("2026-12-14"));
  state.businesses.kiosk = 1_000_000;
  state.upgrades.kiosk = 5;
  const kiosk = BUSINESS_CATALOG.find(item => item.id === "kiosk");
  assert.equal(businessCost(state, kiosk), Number.MAX_SAFE_INTEGER);
  const upgradePrice = businessUpgradeCost(state, kiosk);
  assert.ok(Number.isSafeInteger(upgradePrice));
  assert.ok(upgradePrice > 0);

  const research = RESEARCH_CATALOG.find(item => item.id === "automation");
  state.research.automation = research.max;
  const researchPrice = researchCost(state, research);
  assert.ok(Number.isSafeInteger(researchPrice));
  assert.ok(researchPrice > 0);
});

test("business purchase charges the correct price", () => {
  const now = at("2026-12-14");
  const state = { ...createInitialState(now), coins: 1000 };
  const output = applyGameAction(state, { type: "buy", id: "kiosk" }, now + 1000);
  assert.equal(output.result.price, 20);
  assert.equal(output.state.coins, 980);
  assert.equal(output.state.businesses.kiosk, 1);
  assert.equal(output.state.buys, 1);
});

test("referral businesses are gated by verified referral counts and produce passive income", () => {
  const now = at("2026-12-14");
  const referralBusinesses = BUSINESS_CATALOG.filter(item => item.referralRequired);
  assert.deepEqual(referralBusinesses.map(item => item.referralRequired), [1, 2, 3, 5, 10]);

  for (const item of referralBusinesses) {
    const state = { ...createInitialState(now), coins: 100_000_000 };
    assert.throws(
      () => applyGameAction(state, { type: "buy", id: item.id }, now + 1000, {
        referralCount: item.referralRequired - 1
      }),
      error => error instanceof GameError && error.code === "REFERRAL_REQUIRED"
    );

    const purchased = applyGameAction(
      state,
      { type: "buy", id: item.id },
      now + 1000,
      { referralCount: item.referralRequired }
    );
    assert.equal(purchased.state.businesses[item.id], 1);
    assert.equal(purchased.state.coins, 100_000_000 - item.base);
    assert.ok(passiveIncomePerSecond(purchased.state) > 0);
    assert.ok(Math.abs(businessRate(purchased.state, item) - item.incomePerHour / 3600) < 1e-10);
  }
});

test("business upgrade increases effective income by 35 percent", () => {
  const now = at("2026-12-14");
  const state = { ...createInitialState(now), coins: 10000, businesses: { kiosk: 1 } };
  const item = BUSINESS_CATALOG.find(entry => entry.id === "kiosk");
  const before = businessRate(state, item);
  const output = applyGameAction(state, { type: "upgrade", id: "kiosk" }, now + 1000);
  const after = businessRate(output.state, item);
  assert.equal(output.state.upgrades.kiosk, 1);
  assert.ok(Math.abs(after / before - 1.35) < 1e-10);
});

test("insufficient funds do not mutate the stored balance", () => {
  const now = at("2026-12-14");
  const state = { ...createInitialState(now), coins: 0 };
  assert.throws(
    () => applyGameAction(state, { type: "buy", id: "kiosk" }, now + 1000),
    error => error instanceof GameError && error.code === "INSUFFICIENT_FUNDS"
  );
  assert.equal(state.coins, 0);
});

test("marketing research is checked and changes tap reward", () => {
  const now = at("2026-12-14");
  const state = { ...createInitialState(now), coins: 10000, lifetime: 3000 };
  const output = applyGameAction(state, { type: "research", id: "marketing" }, now + 1000);
  assert.equal(output.state.research.marketing, 1);
  assert.equal(output.state.coins, 9900);
  const tap = applyGameAction(output.state, { type: "tap" }, now + 2000);
  assert.equal(tap.result.reward, 3);
});

test("automation research boosts passive income by ten percent", () => {
  const now = at("2026-12-14");
  const state = { ...createInitialState(now), coins: 10000, lifetime: 10000, businesses: { kiosk: 1 } };
  const before = passiveIncomePerSecond(state);
  const output = applyGameAction(state, { type: "research", id: "automation" }, now + 1000);
  const after = passiveIncomePerSecond(output.state);
  assert.ok(Math.abs(after / before - 1.1) < 1e-10);
});


test("offline income can fund a business purchase, upgrade, and research in the next action", () => {
  const savedAt = at("2026-12-14");
  const actionAt = savedAt + 5 * 60 * 60 * 1000;
  const scenarios = [
    { name: "purchase", action: { type: "buy", id: "market" }, verify: state => assert.equal(state.businesses.market, 1) },
    { name: "upgrade", action: { type: "upgrade", id: "kiosk" }, verify: state => assert.equal(state.upgrades.kiosk, 1) },
    { name: "research", action: { type: "research", id: "marketing" }, verify: state => assert.equal(state.research.marketing, 1) }
  ];

  for (const scenario of scenarios) {
    const savedState = {
      ...createInitialState(savedAt),
      coins: 0,
      lifetime: 1_000_000,
      businesses: { kiosk: 10 },
      lastAt: savedAt
    };
    const output = applyGameAction(savedState, scenario.action, actionAt);
    assert.ok(output.result.offlineEarned > 0, scenario.name);
    assert.ok(output.result.price > 0, scenario.name);
    assert.equal(output.state.coins, output.result.offlineEarned - output.result.price, scenario.name);
    scenario.verify(output.state);
    assert.equal(savedState.coins, 0, "the caller's persisted state must remain unchanged");
    assert.equal(savedState.lastAt, savedAt, "the caller's offline watermark must remain unchanged");
  }
});

test("offline income is capped at five hours regardless of logistics research", () => {
  const now = at("2026-12-14");
  for (const logistics of [0, 1, 2, 3]) {
    const state = {
      ...createInitialState(now), coins: 10000, lifetime: 30000,
      businesses: { kiosk: 1 }, research: { logistics }
    };
    assert.equal(offlineCapHours(state), 5);
    const accrued = accrueOffline({ ...state, lastAt: now }, now + 8 * 60 * 60 * 1000);
    assert.equal(accrued.elapsedMs, 5 * 60 * 60 * 1000);
  }
});

test("offline accrual rejects invalid timestamps before mutating game state", () => {
  const now = at("2026-12-14");
  const state = { ...createInitialState(now), businesses: { kiosk: 1 }, lastAt: now };
  for (const timestamp of [Number.NaN, Number.POSITIVE_INFINITY, now + 0.5, MAX_DATE_TIMESTAMP + 1, Number.MAX_SAFE_INTEGER, -1]) {
    assert.throws(
      () => accrueOffline(state, timestamp),
      error => error instanceof GameError && error.code === "INVALID_TIMESTAMP"
    );
  }
  assert.equal(state.lastAt, now);
  assert.equal(state.coins, 100);
});


test("saved timestamps stay inside the JavaScript date range without clamping valid future clock values", () => {
  assert.equal(sanitizeSavedTimestamp(MAX_DATE_TIMESTAMP, 123), MAX_DATE_TIMESTAMP);
  assert.equal(sanitizeSavedTimestamp(MAX_DATE_TIMESTAMP + 1, 123), 123);
  assert.equal(sanitizeSavedTimestamp(Number.MAX_SAFE_INTEGER, 123), 123);
  assert.equal(sanitizeSavedTimestamp(MAX_DATE_TIMESTAMP - 1000, 123), MAX_DATE_TIMESTAMP - 1000);
});

test("daily reward streak increases after a consecutive UTC day", () => {
  const firstDay = at("2026-12-13");
  const claimed = applyGameAction(createInitialState(firstDay), { type: "claim_daily" }, firstDay + 1000);
  assert.equal(claimed.result.reward, 10);
  const nextDay = applyGameAction(claimed.state, { type: "claim_daily" }, at("2026-12-14") + 1000);
  assert.equal(nextDay.result.streak, 2);
  assert.equal(nextDay.result.reward, 13);
});

test("daily quest cannot be claimed before completion or twice", () => {
  const now = at("2026-12-14");
  const state = createInitialState(now);
  assert.throws(
    () => applyGameAction(state, { type: "claim_quest", id: "tap10" }, now + 1000),
    error => error instanceof GameError && error.code === "QUEST_NOT_COMPLETE"
  );
  state.daily.taps = 10;
  const claimed = applyGameAction(state, { type: "claim_quest", id: "tap10" }, now + 2000);
  assert.equal(claimed.result.reward, 5);
  assert.throws(
    () => applyGameAction(claimed.state, { type: "claim_quest", id: "tap10" }, now + 3000),
    error => error instanceof GameError && error.code === "QUEST_ALREADY_CLAIMED"
  );
});

test("achievement criteria are server-checkable and preserve legacy save compatibility", () => {
  const now = at("2026-12-14");
  const legacy = createInitialState(now);
  legacy.lifetime = 100;
  const clean = sanitizeGameState(legacy, now);
  assert.equal(clean.achievementClaims.first, false);
  assert.equal(getAchievementProgress(clean, "first").unlocked, true);
  assert.equal(ACHIEVEMENTS.length, 11);
  assert.equal(levelFromLifetime(10000), calculatePlayerLevel(10000));
});

test("all achievement rewards survive serialization and UTC daily rollover without duplication", () => {
  const firstDay = Date.parse("2026-12-14T12:00:00.000Z");
  const state = createInitialState(firstDay);
  state.lifetime = 100_000;
  state.streak = 7;
  state.lastAt = firstDay + 1000;

  for (const item of BUSINESS_CATALOG.slice(0, 5)) {
    state.businesses[item.id] = 1;
  }
  for (const item of BUSINESS_CATALOG.slice(0, 3)) {
    state.upgrades[item.id] = 1;
  }
  for (const item of RESEARCH_CATALOG.slice(0, 3)) {
    state.research[item.id] = 1;
  }

  let current = state;
  let expectedReward = 0;
  for (const achievement of ACHIEVEMENTS) {
    const progress = getAchievementProgress(current, achievement.id);
    assert.equal(progress.unlocked, true, achievement.id);
    const claimed = applyGameAction(
      current,
      { type: "claim_achievement", id: achievement.id },
      firstDay + 1000
    );
    expectedReward += achievement.reward;
    assert.equal(claimed.result.reward, achievement.reward, achievement.id);
    assert.equal(claimed.state.achievementClaims[achievement.id], true, achievement.id);
    current = claimed.state;
  }

  assert.equal(current.coins, state.coins + expectedReward);
  const restored = decodePersistedGameState(encodePersistedGameState(current), firstDay + 1000).state;
  const nextDayTimestamp = Date.parse("2026-12-15T00:00:01.000Z");
  restored.lastAt = nextDayTimestamp;
  const nextDay = accrueOffline(restored, nextDayTimestamp).state;

  assert.deepEqual(nextDay.achievementClaims, current.achievementClaims);
  assert.equal(nextDay.daily.date, "2026-12-15");
  assert.equal(nextDay.coins, current.coins);
  for (const achievement of ACHIEVEMENTS) {
    assert.throws(
      () => applyGameAction(nextDay, { type: "claim_achievement", id: achievement.id }, Date.parse("2026-12-15T00:00:02.000Z")),
      error => error instanceof GameError && error.code === "ACHIEVEMENT_ALREADY_CLAIMED",
      achievement.id
    );
  }
});

test("achievement reward is granted once after its server-side condition is met", () => {
  const now = at("2026-12-14");
  const state = createInitialState(now);
  state.lifetime = 100;
  const before = state.coins;
  const claimed = applyGameAction(state, { type: "claim_achievement", id: "first" }, now + 1000);
  assert.equal(claimed.result.reward, 20);
  assert.equal(claimed.state.coins, before + 20);
  assert.equal(claimed.state.achievementClaims.first, true);
  assert.throws(
    () => applyGameAction(claimed.state, { type: "claim_achievement", id: "first" }, now + 2000),
    error => error instanceof GameError && error.code === "ACHIEVEMENT_ALREADY_CLAIMED"
  );
});

test("server refuses an achievement reward before completion", () => {
  const now = at("2026-12-14");
  const state = createInitialState(now);
  assert.throws(
    () => applyGameAction(state, { type: "claim_achievement", id: "first" }, now + 1000),
    error => error instanceof GameError && error.code === "ACHIEVEMENT_NOT_UNLOCKED"
  );
  assert.equal(state.coins, 100);
});

test("server rejects unknown achievement IDs and migrates claimed achievements", () => {
  const now = at("2026-12-14");
  const state = createInitialState(now);
  assert.throws(
    () => applyGameAction(state, { type: "claim_achievement", id: "forged" }, now + 1000),
    error => error instanceof GameError && error.code === "UNKNOWN_ACHIEVEMENT"
  );
  const migrated = sanitizeGameState({ ...state, achievementClaims: { first: true, invented: true } }, now);
  assert.equal(migrated.achievementClaims.first, true);
  assert.equal("invented" in migrated.achievementClaims, false);
});

test("new milestone achievements are server-validated and streak is capped", () => {
  const now = at("2026-12-14");
  const state = createInitialState(now);
  state.businesses.kiosk = 1;
  state.upgrades.kiosk = 1;
  state.research.marketing = 1;
  state.streak = 7;
  assert.equal(getAchievementProgress(state, "first-business").unlocked, true);
  assert.equal(getAchievementProgress(state, "first-upgrade").unlocked, true);
  assert.equal(getAchievementProgress(state, "first-research").unlocked, true);
  assert.equal(getAchievementProgress(state, "week-streak").unlocked, true);
  const migrated = sanitizeGameState({ ...state, streak: 9999 }, now);
  assert.equal(getAchievementProgress(migrated, "week-streak").current, 365);
  assert.equal(levelFromLifetime(10000), calculatePlayerLevel(10000));
});

test("offline income counts toward the daily earn quest on the server", () => {
  const now = at("2026-12-14");
  const state = createInitialState(now);
  state.businesses.kiosk = 1_000_000;
  state.lastAt = now;
  const accrued = accrueOffline(state, now + 1000);
  assert.ok(accrued.earned >= 500);
  assert.equal(accrued.state.daily.earned, accrued.earned);
  const claimed = applyGameAction(state, { type: "claim_quest", id: "earn500" }, now + 1000);
  assert.equal(claimed.result.reward, 10);
  assert.equal(claimed.state.daily.quests.earn500, true);
});

test("daily earn quest enforces its exact 250-coin threshold", () => {
  const now = at("2026-12-14");
  const belowThreshold = createInitialState(now);
  belowThreshold.daily.earned = 249;
  assert.throws(
    () => applyGameAction(belowThreshold, { type: "claim_quest", id: "earn500" }, now + 1000),
    error => error instanceof GameError && error.code === "QUEST_NOT_COMPLETE"
  );

  const atThreshold = createInitialState(now);
  atThreshold.daily.earned = 250;
  const claimed = applyGameAction(atThreshold, { type: "claim_quest", id: "earn500" }, now + 1000);
  assert.equal(claimed.result.reward, 10);
  assert.equal(claimed.state.daily.quests.earn500, true);
});

test("daily claim reward and streak use shared UTC rules at the midnight boundary", () => {
  const firstDay = Date.parse("2026-12-14T23:59:59.000Z");
  const first = applyGameAction(createInitialState(firstDay), { type: "claim_daily" }, firstDay);
  const nextDay = Date.parse("2026-12-15T00:00:01.000Z");
  const second = applyGameAction(first.state, { type: "claim_daily" }, nextDay);
  assert.equal(second.result.streak, 2);
  assert.equal(second.result.reward, 13);
});

test("offline income crossing UTC midnight counts only today's portion toward daily quests", () => {
  const previousDay = Date.parse("2026-12-14T20:00:00.000Z");
  const afterMidnight = Date.parse("2026-12-15T02:00:00.000Z");
  const state = createInitialState(previousDay);
  state.businesses.kiosk = 1;
  state.lastAt = previousDay;
  const accrued = accrueOffline(state, afterMidnight);
  assert.equal(accrued.elapsedMs, 5 * 60 * 60 * 1000);
  assert.equal(accrued.todayElapsedMs, 2 * 60 * 60 * 1000);
  assert.ok(Math.abs(accrued.earned - 6 / 3600 * 5 * 60 * 60) < 1e-8);
  assert.ok(Math.abs(accrued.state.daily.earned - 6 / 3600 * 2 * 60 * 60) < 1e-8);
});

test("game actions reject unknown types and extra fields before mutating player state", () => {
  const now = at("2026-12-14");
  const original = createInitialState(now);
  original.businesses.kiosk = 1;
  original.lastAt = now;
  const before = structuredClone(original);

  assert.throws(
    () => applyGameAction(original, { type: "tap", coins: 999999 }, now + 60_000),
    error => error instanceof GameError && error.code === "INVALID_ACTION_FIELDS"
  );
  assert.throws(
    () => applyGameAction(original, { type: "invented" }, now + 60_000),
    error => error instanceof GameError && error.code === "UNKNOWN_ACTION"
  );
  assert.deepEqual(original, before);
});

test("actions requiring an identifier reject missing, blank, padded and oversized IDs", () => {
  const now = at("2026-12-14");
  for (const action of [
    { type: "buy" },
    { type: "buy", id: "" },
    { type: "buy", id: " kiosk" },
    { type: "buy", id: "k".repeat(65) }
  ]) {
    assert.throws(
      () => applyGameAction(createInitialState(now), action, now + 1000),
      error => error instanceof GameError && error.code === "INVALID_ACTION"
    );
  }
});

test("known action payloads remain accepted with their exact documented fields", () => {
  const now = at("2026-12-14");
  const tap = applyGameAction(createInitialState(now), { type: "tap" }, now + 1000);
  assert.equal(tap.result.type, "tap");
  const purchase = applyGameAction({ ...createInitialState(now), coins: 100 }, { type: "buy", id: "kiosk" }, now + 1000);
  assert.equal(purchase.result.id, "kiosk");
});


test("daily upgrade quest tracks a purchased upgrade and can be claimed once", () => {
  const now = at("2026-12-14");
  const state = { ...createInitialState(now), coins: 10000, businesses: { kiosk: 1 } };
  assert.throws(
    () => applyGameAction(state, { type: "claim_quest", id: "upgrade1" }, now + 1000),
    error => error instanceof GameError && error.code === "QUEST_NOT_COMPLETE"
  );
  const upgraded = applyGameAction(state, { type: "upgrade", id: "kiosk" }, now + 1000);
  assert.equal(upgraded.state.daily.upgrades, 1);
  const claimed = applyGameAction(upgraded.state, { type: "claim_quest", id: "upgrade1" }, now + 2000);
  assert.equal(claimed.result.reward, 15);
  assert.equal(claimed.state.daily.quests.upgrade1, true);
  assert.throws(
    () => applyGameAction(claimed.state, { type: "claim_quest", id: "upgrade1" }, now + 3000),
    error => error instanceof GameError && error.code === "QUEST_ALREADY_CLAIMED"
  );
});


test("removed research quest cannot be claimed when its business panel is unavailable", () => {
  const now = at("2026-12-14");
  const state = { ...createInitialState(now), coins: 10000, lifetime: 10000 };
  assert.throws(
    () => applyGameAction(state, { type: "claim_quest", id: "research1" }, now + 1000),
    error => error instanceof GameError && error.code === "UNKNOWN_QUEST"
  );
});

test("legacy states receive an empty resource inventory", () => {
  const state = sanitizeGameState({ coins: 200, businesses: { market: 1 } }, at("2026-12-14"));
  assert.deepEqual(state.resources, { food:0, components:0, data:0, alloys:0 });
});

test("offline production simulates stock flow and applies supply coverage to income", () => {
  const now = at("2026-12-14");
  const state = {
    ...createInitialState(now),
    businesses: { market:2, restaurant:7 },
    research: { logistics:1 },
    resources: { food:0 },
    lastAt: now
  };
  const fullSupply = passiveIncomePerSecond({ ...state, resources:{ food:1000 } });
  const result = accrueOffline(state, now + 60 * 60 * 1000);
  assert.ok(result.state.resources.food < 0.001);
  assert.ok(result.earned < fullSupply * 3600);
  assert.ok(result.earned > 0);
});

test("server rejects resource purchases that exceed shared warehouse capacity", () => {
  const now = at("2026-12-14");
  const state = {
    ...createInitialState(now),
    coins: 10_000,
    resources: { food: 300, components: 200, data: 0, alloys: 0 },
    lastAt: now
  };
  const before = structuredClone(state);
  assert.throws(
    () => applyGameAction(state, { type: "trade_resource", id: "data", side: "buy", quantity: 1 }, now),
    error => error instanceof GameError && error.code === "WAREHOUSE_FULL"
  );
  assert.deepEqual(state, before);
});

test("resource market trade is server-validated and updates inventory and capital",()=>{
  const now=at("2026-12-14");
  const state={...createInitialState(now),coins:10000};
  const bought=applyGameAction(state,{type:"trade_resource",id:"food",side:"buy",quantity:10},now+1000);
  assert.equal(bought.state.resources.food,10);
  assert.equal(bought.state.coins,10000-bought.result.total);
  const sold=applyGameAction(bought.state,{type:"trade_resource",id:"food",side:"sell",quantity:5},now+2000);
  assert.equal(sold.state.resources.food,5);
  assert.equal(sold.state.coins,bought.state.coins+sold.result.total);
});
test("resource market rejects oversized, invalid and unaffordable trades",()=>{
  const now=at("2026-12-14");
  const state={...createInitialState(now),coins:0};
  assert.throws(()=>applyGameAction(state,{type:"trade_resource",id:"food",side:"buy",quantity:1},now+1000),e=>e.code==="INSUFFICIENT_FUNDS");
  assert.throws(()=>applyGameAction(state,{type:"trade_resource",id:"food",side:"buy",quantity:10001},now+1000),e=>e.code==="INVALID_TRADE_QUANTITY");
  assert.throws(()=>applyGameAction(state,{type:"trade_resource",id:"food",side:"gift",quantity:1},now+1000),e=>e.code==="INVALID_TRADE_SIDE");
});


test("clock rollback does not move the saved accrual watermark backwards or duplicate income", () => {
  const savedAt = at("2026-12-14") + 60 * 60 * 1000;
  const rolledBackNow = savedAt - 30 * 60 * 1000;
  const state = {
    ...createInitialState(savedAt),
    coins: 100,
    lifetime: 100,
    businesses: { kiosk: 1 },
    lastAt: savedAt
  };

  const rollback = accrueOffline(state, rolledBackNow);
  assert.equal(rollback.elapsedMs, 0);
  assert.equal(rollback.earned, 0);
  assert.equal(rollback.state.lastAt, savedAt);

  const afterClockCatchesUp = accrueOffline(rollback.state, savedAt + 60 * 60 * 1000);
  assert.equal(afterClockCatchesUp.elapsedMs, 60 * 60 * 1000);
  assert.ok(Math.abs(afterClockCatchesUp.earned - 6 * 1.025) < 1e-8);
});

test("legacy future last-tap timestamps do not impose a speed limit", () => {
  const savedTapAt = at("2026-12-14") + 60 * 60 * 1000;
  const rolledBackNow = savedTapAt - 10_000;
  const state = {
    ...createInitialState(rolledBackNow),
    lastTapAt: savedTapAt
  };
  const clean = sanitizeGameState(state, rolledBackNow);
  assert.equal(clean.lastTapAt, savedTapAt);
  const tapped = applyGameAction(clean, { type: "tap" }, rolledBackNow);
  assert.equal(tapped.state.taps, 1);
});


test("fractional or unsafe saved timestamps fall back safely instead of zeroing timers", () => {
  const now = at("2026-12-14");
  const clean = sanitizeGameState({
    ...createInitialState(now),
    lastAt: now + 0.5,
    lastTapAt: now + 0.5
  }, now);
  assert.equal(clean.lastAt, now);
  assert.equal(clean.lastTapAt, 0);

  const unsafe = sanitizeGameState({
    ...createInitialState(now),
    lastAt: Number.MAX_SAFE_INTEGER + 1,
    lastTapAt: Number.MAX_SAFE_INTEGER + 1
  }, now);
  assert.equal(unsafe.lastAt, now);
  assert.equal(unsafe.lastTapAt, 0);
});


test("new saves start with a full server-owned energy reserve", () => {
  const now = at("2026-12-14");
  const state = createInitialState(now);
  assert.equal(state.energy, ENERGY_CAPACITY);
  assert.equal(state.energyAt, now);
});

test("tap consumes one energy and regeneration resumes two seconds after the last tap", () => {
  const now = at("2026-12-14");
  const starting = { ...createInitialState(now), energy: 250 };
  const first = applyGameAction(starting, { type: "tap" }, now + 1000);
  assert.equal(first.state.energy, 249.5); // One second of idle regeneration, then one tap.
  const beforeGrace = accrueOffline(first.state, now + 2999);
  assert.equal(beforeGrace.state.energy, 249.5);
  const graceBoundary = accrueOffline(beforeGrace.state, now + 3000);
  assert.equal(graceBoundary.state.energy, 249.5);
  const oneSecond = accrueOffline(graceBoundary.state, now + 4000);
  assert.equal(oneSecond.state.energy, 250);
  assert.equal(ENERGY_REGEN_PER_SECOND, 0.5);
});

test("every new tap restarts the two-second energy regeneration delay", () => {
  const now = at("2026-12-14");
  const starting = { ...createInitialState(now), energy: 250 };
  const first = applyGameAction(starting, { type: "tap" }, now + 1000);
  const second = applyGameAction(first.state, { type: "tap" }, now + 2500);
  assert.equal(second.state.energy, 248.5); // The two-second delay prevents regeneration.
  const beforeGrace = accrueOffline(second.state, now + 4499);
  assert.equal(beforeGrace.state.energy, 248.5);
  const graceBoundary = accrueOffline(beforeGrace.state, now + 4500);
  assert.equal(graceBoundary.state.energy, 248.5);
  const oneSecond = accrueOffline(graceBoundary.state, now + 5500);
  assert.equal(oneSecond.state.energy, 249);
});

test("energy cannot become negative and depleted taps are rejected", () => {
  const now = at("2026-12-14");
  const empty = {
    ...createInitialState(now),
    energy: 0,
    energyAt: now + 60_000,
    lastAt: now + 60_000,
    lastTapAt: 0
  };
  assert.throws(
    () => applyGameAction(empty, { type: "tap" }, now + 60_000),
    error => error instanceof GameError && error.code === "ENERGY_DEPLETED" && error.status === 429
  );
  assert.equal(empty.energy, 0);
});

test("energy regeneration is capped and clock rollback cannot move its watermark backwards", () => {
  const now = at("2026-12-14");
  const state = { ...createInitialState(now), energy: 480, energyAt: now + 10_000 };
  const rollback = accrueOffline(state, now + 5_000);
  assert.equal(rollback.state.energy, 480);
  assert.equal(rollback.state.energyAt, now + 10_000);
  const recovered = accrueOffline(rollback.state, now + 10_000 + 60_000);
  assert.equal(recovered.state.energy, 500);
});

test("older persisted saves migrate to schema v4 and scale the legacy economy and energy", () => {
  const now = at("2026-12-14");
  const legacyState = createInitialState(now);
  legacyState.coins = 9876;
  legacyState.taps = 321;
  legacyState.businesses.kiosk = 7;
  legacyState.energy = 1000; // Full reserve under the previous 1,000-capacity rules.
  const decoded = decodePersistedGameState({ schemaVersion: 1, state: legacyState }, now + 5000);
  assert.equal(GAME_STATE_SCHEMA_VERSION, 4);
  assert.equal(decoded.needsMigration, true);
  assert.equal(decoded.state.coins, 994);
  assert.equal(decoded.state.taps, 321);
  assert.equal(decoded.state.businesses.kiosk, 7);
  assert.equal(decoded.state.energy, ENERGY_CAPACITY);
  assert.equal(decoded.state.energyAt, now);
});


test("schema v3 balances and half-full 10,000 energy reserves migrate to the compact economy", () => {
  const now = at("2026-12-14");
  const legacyState = { ...createInitialState(now), coins: 10_000, lifetime: 40_000, energy: 5_000 };
  const decoded = decodePersistedGameState({ schemaVersion: 3, state: legacyState }, now + 1000);
  assert.equal(decoded.needsMigration, true);
  assert.equal(decoded.state.coins, 1_000);
  assert.equal(decoded.state.lifetime, 2_000);
  assert.equal(decoded.state.energy, 250);
});

test("schema v3 migration preserves a veteran's earned level after compacting lifetime totals", () => {
  const now = at("2026-12-14");
  const oldLifetime = 1_000_000_000;
  const legacyLevel = 1 + Math.floor(Math.log10(1 + oldLifetime / 1000) * 2.1);
  const legacyState = { ...createInitialState(now), lifetime: oldLifetime, coins: oldLifetime, energy: 5_000 };
  const decoded = decodePersistedGameState({ schemaVersion: 3, state: legacyState }, now + 1000);
  assert.equal(calculatePlayerLevel(decoded.state.lifetime), legacyLevel);
  assert.ok(decoded.state.lifetime < oldLifetime);
});

test("energy reserve is 500 and power research improves regeneration instead of raising the cap", () => {
  const now = at("2026-12-14");
  const state = { ...createInitialState(now), coins: 10_000, lifetime: 3_000, energy: 250 };
  assert.equal(energyCapacity(state), 500);
  assert.equal(energyRegenerationPerSecond(state), ENERGY_REGEN_PER_SECOND);
  const upgraded = applyGameAction(state, { type: "research", id: "power" }, now + 1000);
  assert.equal(upgraded.state.research.power, 1);
  assert.equal(energyCapacity(upgraded.state), 500);
  assert.equal(energyRegenerationPerSecond(upgraded.state), ENERGY_REGEN_PER_SECOND + ENERGY_REGEN_PER_POWER_LEVEL);
  assert.equal(upgraded.state.coins, 9880);
  const regenerated = accrueOffline(upgraded.state, now + 61_000);
  assert.equal(regenerated.state.energy, 286.5);
  assert.equal(energyCapacity(regenerated.state), 500);
});


test("referral businesses keep a controlled 10% payback advantage over same-tier ordinary businesses", () => {
  const pairs = [
    ["partner_pavilion", "workshop"],
    ["logistics_center", "restaurant"],
    ["commerce_tower", "factory"],
    ["global_hub", "tech"],
    ["empire_headquarters", "tower"]
  ];
  for (const [referralId, ordinaryId] of pairs) {
    const referral = BUSINESS_CATALOG.find(item => item.id === referralId);
    const ordinary = BUSINESS_CATALOG.find(item => item.id === ordinaryId);
    const referralPayback = businessCost({ businesses: {} }, referral) / referral.incomePerHour;
    const ordinaryPayback = businessCost({ businesses: {} }, ordinary) / ordinary.incomePerHour;
    const relativePayback = referralPayback / ordinaryPayback;
    assert.ok(relativePayback >= 0.89 && relativePayback <= 0.91,
      referralId + " must remain about 10% faster to pay back than " + ordinaryId +
      "; got " + relativePayback);
  }
});

test("referral count is needed only for purchases of referral-gated businesses", () => {
  assert.equal(requiresReferralCount({ type: "tap" }), false);
  assert.equal(requiresReferralCount({ type: "upgrade", id: "partner_pavilion" }), false);
  assert.equal(requiresReferralCount({ type: "buy", id: "kiosk" }), false);
  assert.equal(requiresReferralCount({ type: "buy", id: "unknown_business" }), false);
  const gated = BUSINESS_CATALOG.filter(item => item.referralRequired > 0);
  assert.ok(gated.length > 0);
  for (const business of gated) {
    assert.equal(requiresReferralCount({ type: "buy", id: business.id }), true, business.id);
  }
});

test("server action rejects a resource sale that would overflow coins without consuming inventory", () => {
  const now = at("2026-12-14");
  const quote = getResourceMarketQuote("alloys", now);
  const state = {
    ...createInitialState(now),
    coins: Number.MAX_SAFE_INTEGER - quote.sellPrice + 1,
    resources: { alloys: 5 },
    lastAt: now
  };
  const before = structuredClone(state);
  assert.throws(
    () => applyGameAction(state, { type: "trade_resource", id: "alloys", side: "sell", quantity: 1 }, now),
    error => error instanceof GameError && error.code === "BALANCE_CAP"
  );
  assert.deepEqual(state, before);
});


test("portfolio passive income reuses the same business-rate rules across chains and synergies", () => {
  const now = at("2026-12-14");
  const state = {
    ...createInitialState(now),
    lifetime: 250_000,
    businesses: {
      kiosk: 2, market: 3, workshop: 2, restaurant: 2,
      factory: 2, tech: 2, tower: 1, space: 1
    },
    upgrades: { kiosk: 2, restaurant: 1, factory: 3, tech: 2 },
    research: { automation: 2, logistics: 2, marketing: 1, power: 1 },
    resources: { food: 120, components: 80, data: 60, alloys: 40 },
    doctrine: "industrial"
  };
  const expected = BUSINESS_CATALOG.reduce(
    (sum, item) => sum + (state.businesses[item.id] ?? 0) * businessRate(state, item),
    0
  );
  const actual = passiveIncomePerSecond(state);
  assert.ok(Math.abs(actual - expected) < 1e-9);
  assert.ok(actual > 0);
});


test("complete gameplay lifecycle preserves taps, purchases, passive income and restart state", () => {
  const startedAt = at("2026-12-14");
  const initial = createInitialState(startedAt);

  const tapped = applyGameAction(initial, { type: "tap" }, startedAt + 1_000);
  assert.equal(tapped.state.taps, 1);
  assert.equal(tapped.state.energy, 499);
  assert.equal(tapped.state.coins, 101);

  const purchased = applyGameAction(
    tapped.state,
    { type: "buy", id: "kiosk" },
    startedAt + 3_000
  );
  assert.equal(purchased.state.buys, 1);
  assert.equal(purchased.state.businesses.kiosk, 1);
  assert.equal(purchased.state.coins, 81);

  const saved = encodePersistedGameState(purchased.state);
  const restored = decodePersistedGameState(saved, startedAt + 3_000);
  assert.equal(restored.needsMigration, false);
  assert.equal(restored.state.businesses.kiosk, 1);
  assert.equal(restored.state.taps, 1);
  assert.equal(restored.state.buys, 1);

  const rate = passiveIncomePerSecond(restored.state);
  assert.ok(rate > 0, "a purchased business must produce passive income after restoration");

  const resumedAt = startedAt + 3_603_000;
  const resumed = accrueOffline(restored.state, resumedAt);
  assert.ok(resumed.earned > 0, "offline income must accrue after restart");
  assert.ok(resumed.earned <= rate * 5 * 60 * 60, "offline income must respect the five-hour cap");
  assert.equal(resumed.state.lastAt, resumedAt);
  assert.ok(resumed.state.energy > restored.state.energy, "energy must regenerate while away");

  const savedAgain = encodePersistedGameState(resumed.state);
  const reopened = decodePersistedGameState(savedAgain, resumedAt);
  const sameTimeRead = accrueOffline(reopened.state, resumedAt);
  assert.equal(sameTimeRead.earned, 0, "reopening the same saved state must not duplicate offline income");
  assert.equal(sameTimeRead.state.coins, resumed.state.coins);
});


test("rejected gameplay actions never mutate the caller's saved state", () => {
  const startedAt = at("2026-12-14");
  const timestamp = startedAt + 60 * 60 * 1000;
  const gatedBusiness = BUSINESS_CATALOG.find(item => Number.isSafeInteger(item.referralRequired) && item.referralRequired > 0);
  assert.ok(gatedBusiness, "the catalog must contain a referral-gated business for this regression case");
  const cases = [
    {
      name: "insufficient funds",
      action: { type: "buy", id: "kiosk" },
      prepare(state) { state.coins = 0; }
    },
    {
      name: "depleted energy",
      action: { type: "tap" },
      prepare(state) {
        state.energy = 0;
        state.energyAt = timestamp;
        state.lastTapAt = timestamp;
      }
    },
    {
      name: "incomplete daily quest",
      action: { type: "claim_quest", id: "tap10" },
      prepare(state) {}
    },
    {
      name: "missing verified referrals",
      action: { type: "buy", id: gatedBusiness.id },
      prepare(state) {
        state.coins = 1_000_000_000;
        state.lifetime = 1_000_000_000;
      }
    }
  ];

  for (const scenario of cases) {
    const savedState = createInitialState(startedAt);
    savedState.lastAt = startedAt;
    scenario.prepare(savedState);
    const before = structuredClone(savedState);
    const context = scenario.name === "missing verified referrals" ? { referralCount: 0 } : {};

    assert.throws(
      () => applyGameAction(savedState, scenario.action, timestamp, context),
      error => error instanceof GameError && (
        scenario.name !== "missing verified referrals" || error.code === "REFERRAL_REQUIRED"
      ),
      scenario.name
    );
    assert.deepEqual(savedState, before, `${scenario.name}: rejected action must not mutate the caller's save`);
  }
});


test("daily reward can be claimed once per UTC date and streak resets after a missed date", () => {
  const dayOne = Date.parse("2026-12-14T23:59:59.000Z");
  const first = applyGameAction(createInitialState(dayOne), { type: "claim_daily" }, dayOne);
  assert.equal(first.result.streak, 1);
  assert.equal(first.result.reward, 10);
  assert.throws(
    () => applyGameAction(first.state, { type: "claim_daily" }, Date.parse("2026-12-14T23:59:59.999Z")),
    error => error instanceof GameError && error.code === "DAILY_ALREADY_CLAIMED"
  );
  const nextUtcDay = Date.parse("2026-12-15T00:00:00.001Z");
  const second = applyGameAction(first.state, { type: "claim_daily" }, nextUtcDay);
  assert.equal(second.result.streak, 2);
  assert.equal(second.result.reward, 13);
  const afterMissedDay = Date.parse("2026-12-17T00:00:00.000Z");
  const restarted = applyGameAction(second.state, { type: "claim_daily" }, afterMissedDay);
  assert.equal(restarted.result.streak, 1);
  assert.equal(restarted.result.reward, 10);
});

test("daily reward milestone bonuses are granted on exact streak days 14 and 30", () => {
  const timestamp14 = Date.parse("2026-12-14T12:00:00.000Z");
  const state14 = createInitialState(timestamp14);
  state14.streak = 13;
  state14.lastDailyClaim = "2026-12-13";
  const day14 = applyGameAction(state14, { type: "claim_daily" }, timestamp14);
  assert.equal(day14.result.streak, 14);
  assert.equal(day14.result.reward, 55);
  const timestamp30 = Date.parse("2026-12-30T12:00:00.000Z");
  const state30 = createInitialState(timestamp30);
  state30.streak = 29;
  state30.lastDailyClaim = "2026-12-29";
  const day30 = applyGameAction(state30, { type: "claim_daily" }, timestamp30);
  assert.equal(day30.result.streak, 30);
  assert.equal(day30.result.reward, 73);
});

test("UTC day rollover resets daily quest progress and claims but preserves permanent achievements", () => {
  const previousDay = Date.parse("2026-12-14T23:59:00.000Z");
  const state = createInitialState(previousDay);
  state.daily.taps = 10;
  state.daily.buys = 3;
  state.daily.earned = 750;
  state.daily.quests.tap10 = true;
  state.daily.quests.buy3 = true;
  state.achievementClaims.first = true;
  const nextDay = Date.parse("2026-12-15T00:01:00.000Z");
  const output = applyGameAction(state, { type: "tap" }, nextDay);
  assert.equal(output.state.daily.date, "2026-12-15");
  assert.equal(output.state.daily.taps, 1);
  assert.equal(output.state.daily.buys, 0);
  assert.equal(output.state.daily.earned, 1); // Only the new day's tap reward counts.
  assert.equal(output.state.daily.quests.tap10, false);
  assert.equal(output.state.daily.quests.buy3, false);
  assert.equal(output.state.daily.quests.upgrade1, false);
  assert.equal(output.state.daily.quests.earn500, false);
  assert.equal(output.state.daily.claimed, false);
  assert.equal(output.state.achievementClaims.first, true);
});

test("daily quest reward cannot be claimed twice across retries, but becomes available after UTC rollover", () => {
  const dayOne = Date.parse("2026-12-14T12:00:00.000Z");
  const state = createInitialState(dayOne);
  state.daily.taps = 10;
  const claimed = applyGameAction(state, { type: "claim_quest", id: "tap10" }, dayOne);
  assert.equal(claimed.result.reward, 5);
  assert.throws(
    () => applyGameAction(claimed.state, { type: "claim_quest", id: "tap10" }, dayOne + 1),
    error => error instanceof GameError && error.code === "QUEST_ALREADY_CLAIMED"
  );
  const nextDay = Date.parse("2026-12-15T12:00:00.000Z");
  const nextState = {
    ...claimed.state,
    daily: {
      ...claimed.state.daily,
      date: "2026-12-15",
      taps: 10,
      quests: { ...claimed.state.daily.quests, tap10: false }
    }
  };
  const nextClaim = applyGameAction(nextState, { type: "claim_quest", id: "tap10" }, nextDay);
  assert.equal(nextClaim.result.reward, 5);
  assert.equal(nextClaim.state.daily.quests.tap10, true);
});
