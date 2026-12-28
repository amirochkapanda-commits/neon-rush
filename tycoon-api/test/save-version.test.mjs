import test from "node:test";
import assert from "node:assert/strict";
import {
  createInitialState, decodePersistedGameState, encodePersistedGameState,
  GAME_STATE_SCHEMA_VERSION, GameError
} from "../game.mjs";

const timestamp = Date.parse("2026-12-14T12:00:00.000Z");

test("legacy unversioned player saves migrate without losing progress", () => {
  const legacy = createInitialState(timestamp);
  Object.assign(legacy, { coins: 12345, lifetime: 54321, taps: 321, streak: 9 });
  legacy.businesses.kiosk = 7;
  legacy.research.marketing = 2;
  legacy.achievementClaims.first = true;

  const decoded = decodePersistedGameState(legacy, timestamp);
  assert.equal(decoded.needsMigration, true);
  assert.equal(decoded.state.coins, Math.round(Math.sqrt(12345 * 100)));
  assert.equal(decoded.state.lifetime, Math.round(Math.sqrt(54321 * 100)));
  assert.equal(decoded.state.taps, 321);
  assert.equal(decoded.state.streak, 9);
  assert.equal(decoded.state.businesses.kiosk, 7);
  assert.equal(decoded.state.research.marketing, 2);
  assert.equal(decoded.state.achievementClaims.first, true);
});

test("current versioned save round-trips without a migration flag", () => {
  const state = createInitialState(timestamp);
  state.coins = 9876;
  state.businesses.market = 3;
  const encoded = encodePersistedGameState(state);
  const decoded = decodePersistedGameState(encoded, timestamp);

  assert.equal(encoded.schemaVersion, GAME_STATE_SCHEMA_VERSION);
  assert.equal(decoded.needsMigration, false);
  assert.equal(decoded.state.coins, 9876);
  assert.equal(decoded.state.businesses.market, 3);
});

test("older envelope versions are upgraded to the current schema", () => {
  const state = createInitialState(timestamp);
  state.coins = 777;
  const decoded = decodePersistedGameState({ schemaVersion: 0, state }, timestamp);
  assert.equal(decoded.needsMigration, true);
  assert.equal(decoded.state.coins, Math.round(Math.sqrt(777 * 100)));
});

test("future or malformed save versions fail closed instead of resetting progress", () => {
  const state = createInitialState(timestamp);
  const cases = [
    [{ schemaVersion: 99, state }, "SAVE_VERSION_UNSUPPORTED", 409],
    [{ schemaVersion: "1", state }, "INVALID_SAVE_FORMAT", 500],
    [{ schemaVersion: 1, state: null }, "INVALID_SAVE_FORMAT", 500],
    [null, "INVALID_SAVE_FORMAT", 500],
    [{ schemaVersion: -1, state }, "INVALID_SAVE_FORMAT", 500]
  ];

  for (const [raw, code, status] of cases) {
    assert.throws(
      () => decodePersistedGameState(raw, timestamp),
      error => error instanceof GameError && error.code === code && error.status === status
    );
  }
});

test("save encoder sanitizes state before it is written to persistent storage", () => {
  const state = createInitialState(timestamp);
  state.coins = 42;
  state.businesses.kiosk = 1_000_001;
  const encoded = encodePersistedGameState(state);
  assert.equal(encoded.state.coins, 42);
  assert.equal(encoded.state.businesses.kiosk, 1_000_000);
});
