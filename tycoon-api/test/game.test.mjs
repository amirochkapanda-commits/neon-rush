import test from "node:test";
import assert from "node:assert/strict";
import {
  createInitialState, applyGameAction, passiveIncomePerSecond,
  businessRate, BUSINESS_CATALOG, GameError, offlineCapHours
} from "../game.mjs";

const at = value => Date.parse(value + "T12:00:00.000Z");

test("tap awards the server-calculated reward and updates counters", () => {
  const now = at("2026-12-14");
  const output = applyGameAction(createInitialState(now), { type: "tap" }, now + 1000);
  assert.equal(output.result.reward, 1);
  assert.equal(output.state.coins, 101);
  assert.equal(output.state.taps, 1);
  assert.equal(output.state.daily.taps, 1);
});

test("tap rate limit rejects repeated actions", () => {
  const now = at("2026-12-14");
  const once = applyGameAction(createInitialState(now), { type: "tap" }, now + 1000);
  assert.throws(
    () => applyGameAction(once.state, { type: "tap" }, now + 1050),
    error => error instanceof GameError && error.code === "TAP_TOO_FAST" && error.status === 429
  );
});

test("business purchase charges the correct price", () => {
  const now = at("2026-12-14");
  const state = { ...createInitialState(now), coins: 1000 };
  const output = applyGameAction(state, { type: "buy", id: "kiosk" }, now + 1000);
  assert.equal(output.result.price, 25);
  assert.equal(output.state.coins, 975);
  assert.equal(output.state.businesses.kiosk, 1);
  assert.equal(output.state.buys, 1);
});

test("business upgrade increases effective income by 45 percent", () => {
  const now = at("2026-12-14");
  const state = { ...createInitialState(now), coins: 10000, businesses: { kiosk: 1 } };
  const item = BUSINESS_CATALOG.find(entry => entry.id === "kiosk");
  const before = businessRate(state, item);
  const output = applyGameAction(state, { type: "upgrade", id: "kiosk" }, now + 1000);
  const after = businessRate(output.state, item);
  assert.equal(output.state.upgrades.kiosk, 1);
  assert.ok(Math.abs(after / before - 1.45) < 1e-10);
});

test("insufficient funds do not mutate the stored balance", () => {
  const now = at("2026-12-14");
  const state = { ...createInitialState(now), coins: 0 };
  assert.throws(
    () => applyGameAction(state, { type: "buy", id: "kiosk" }, now + 1000),
    error => error instanceof GameError && error.code === "INSUFFICIENT_FUNDS"
  );
  assert.equal(state.coins, 100);
});

test("marketing research is checked and changes tap reward", () => {
  const now = at("2026-12-14");
  const state = { ...createInitialState(now), coins: 10000, lifetime: 3000 };
  const output = applyGameAction(state, { type: "research", id: "marketing" }, now + 1000);
  assert.equal(output.state.research.marketing, 1);
  assert.equal(output.state.coins, 9650);
  const tap = applyGameAction(output.state, { type: "tap" }, now + 2000);
  assert.equal(tap.result.reward, 4);
});

test("automation research boosts passive income by ten percent", () => {
  const now = at("2026-12-14");
  const state = { ...createInitialState(now), coins: 10000, lifetime: 10000, businesses: { kiosk: 1 } };
  const before = passiveIncomePerSecond(state);
  const output = applyGameAction(state, { type: "research", id: "automation" }, now + 1000);
  const after = passiveIncomePerSecond(output.state);
  assert.ok(Math.abs(after / before - 1.1) < 1e-10);
});

test("logistics research extends offline income cap to fourteen hours", () => {
  const now = at("2026-12-14");
  const state = {
    ...createInitialState(now), coins: 10000, lifetime: 30000,
    businesses: { kiosk: 1 }, research: { logistics: 3 }
  };
  assert.equal(offlineCapHours(state), 14);
});

test("daily reward streak increases after a consecutive UTC day", () => {
  const firstDay = at("2026-12-13");
  const claimed = applyGameAction(createInitialState(firstDay), { type: "claim_daily" }, firstDay + 1000);
  assert.equal(claimed.result.reward, 75);
  const nextDay = applyGameAction(claimed.state, { type: "claim_daily" }, at("2026-12-14") + 1000);
  assert.equal(nextDay.result.streak, 2);
  assert.equal(nextDay.result.reward, 100);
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
  assert.equal(claimed.result.reward, 40);
  assert.throws(
    () => applyGameAction(claimed.state, { type: "claim_quest", id: "tap10" }, now + 3000),
    error => error instanceof GameError && error.code === "QUEST_ALREADY_CLAIMED"
  );
});
