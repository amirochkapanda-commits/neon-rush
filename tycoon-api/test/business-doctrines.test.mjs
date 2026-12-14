import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, applyGameAction, passiveIncomePerSecond, GameError, sanitizeGameState } from "../game.mjs";

const now = Date.parse("2026-12-14T12:00:00.000Z");

test("server allows a single doctrine choice after level and sector requirements", () => {
  const state = createInitialState(now);
  state.coins = 10000;
  state.lifetime = 100000;
  state.businesses.kiosk = 1;
  const selected = applyGameAction(state, { type: "choose_doctrine", id: "consumer" }, now + 1000);
  assert.equal(selected.state.doctrine, "consumer");
  assert.equal(selected.result.id, "consumer");
});

test("server refuses early, unsupported and repeated doctrine choices", () => {
  const early = createInitialState(now);
  early.coins = 10000;
  early.businesses.kiosk = 1;
  assert.throws(() => applyGameAction(early, { type: "choose_doctrine", id: "consumer" }, now + 1000),
    error => error instanceof GameError && error.code === "DOCTRINE_LOCKED");
  const noSector = createInitialState(now);
  noSector.coins = 10000;
  noSector.lifetime = 100000;
  noSector.businesses.factory = 1;
  assert.throws(() => applyGameAction(noSector, { type: "choose_doctrine", id: "consumer" }, now + 1000),
    error => error instanceof GameError && error.code === "DOCTRINE_REQUIREMENT");
  const ready = { ...noSector, businesses: { kiosk: 1 } };
  const chosen = applyGameAction(ready, { type: "choose_doctrine", id: "consumer" }, now + 1000);
  assert.throws(() => applyGameAction(chosen.state, { type: "choose_doctrine", id: "industrial" }, now + 2000),
    error => error instanceof GameError && error.code === "DOCTRINE_ALREADY_CHOSEN");
});

test("doctrine improves only matching businesses and survives state sanitization", () => {
  const state = createInitialState(now);
  state.coins = 10000;
  state.lifetime = 100000;
  state.businesses = { kiosk: 1, factory: 1 };
  const before = passiveIncomePerSecond(state);
  const selected = applyGameAction(state, { type: "choose_doctrine", id: "consumer" }, now + 1000);
  const after = passiveIncomePerSecond(selected.state);
  assert.ok(after > before);
  assert.equal(sanitizeGameState(selected.state, now + 2000).doctrine, "consumer");
  assert.equal(sanitizeGameState({ ...state, doctrine: "forged" }, now + 2000).doctrine, null);
});
