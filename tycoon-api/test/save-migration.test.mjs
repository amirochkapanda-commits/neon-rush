import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, accrueOffline } from "../game.mjs";
import { prepareLegacySaveImport, isPristineServerSave, migrateLegacySave } from "../save-migration.mjs";

const identity = { id: "123456789", firstName: "Test", username: "test_user" };

test("legacy import sanitizes state and ignores client timestamps for offline accrual", () => {
  const now = Date.UTC(2026, 11, 20);
  const raw = {
    coins: 12345, lifetime: 20000, taps: 42, businesses: { kiosk: 3 },
    upgrades: { kiosk: 2 }, research: { logistics: 1 },
    lastAt: now - 100 * 60 * 60 * 1000, lastTapAt: now, energyAt: now - 100 * 60 * 60 * 1000
  };
  const imported = prepareLegacySaveImport(raw, now);
  assert.equal(imported.state.coins, Math.round(Math.sqrt(12345 * 100)));
  assert.equal(imported.state.lifetime, Math.round(Math.sqrt(20000 * 100)));
  assert.equal(imported.state.businesses.kiosk, 3);
  assert.equal(imported.state.lastAt, now);
  assert.equal(imported.state.lastTapAt, 0);
  assert.equal(imported.state.energyAt, now, "untrusted client energy timestamps must be rebased on import");
  assert.match(imported.sourceHash, /^[a-f0-9]{64}$/);
});

test("legacy import rejects timestamps outside the JavaScript date range", () => {
  for (const timestamp of [Number.MAX_SAFE_INTEGER, 8_640_000_000_000_001]) {
    assert.throws(
      () => prepareLegacySaveImport({ businesses: {} }, timestamp),
      { code: "INVALID_LEGACY_SAVE" }
    );
  }
});

test("legacy import rejects malformed save objects", () => {
  for (const raw of [null, [], {}, { businesses: [] }, { businesses: null }]) {
    assert.throws(() => prepareLegacySaveImport(raw, Date.UTC(2026, 11, 20)), { code: "INVALID_LEGACY_SAVE" });
  }
});

test("only an untouched initial server state is eligible for migration", () => {
  const now = Date.UTC(2026, 11, 20);
  const initial = createInitialState(now);
  assert.equal(isPristineServerSave(initial, now), true);
  assert.equal(isPristineServerSave({ ...initial, coins: 101 }, now), false);
  assert.equal(isPristineServerSave({ ...initial, businesses: { ...initial.businesses, kiosk: 1 } }, now), false);
});

test("a fresh server session remains eligible for local-save migration after its time anchors advance", () => {
  const openedAt = Date.UTC(2026, 11, 20, 10, 0, 0);
  const migrationAt = openedAt + 5 * 60 * 1000;
  const sessionState = accrueOffline(createInitialState(openedAt), openedAt + 1000).state;
  assert.notEqual(sessionState.energyAt, migrationAt);
  assert.equal(isPristineServerSave(sessionState, migrationAt), true);
  assert.equal(isPristineServerSave({ ...sessionState, energy: sessionState.energy - 1 }, migrationAt), false);
});

function fakePool({ gameState = createInitialState(Date.UTC(2026, 11, 20)), revision = 0, priorHash = null } = {}) {
  const calls = [];
  const client = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") return { rowCount: null, rows: [] };
      if (sql.startsWith("INSERT INTO tycoon_players")) return { rowCount: 1, rows: [] };
      if (sql.startsWith("SELECT game_state, revision")) return {
        rowCount: 1, rows: [{ game_state: { schemaVersion: 4, state: gameState }, revision }]
      };
      if (sql.startsWith("SELECT source_hash")) return priorHash === null
        ? { rowCount: 0, rows: [] }
        : { rowCount: 1, rows: [{ source_hash: priorHash }] };
      if (sql.startsWith("UPDATE tycoon_players")) return { rowCount: 1, rows: [{ revision: revision + 1 }] };
      if (sql.startsWith("INSERT INTO tycoon_save_migrations")) return { rowCount: 1, rows: [] };
      throw new Error("Unexpected SQL: " + sql);
    },
    release() { calls.push({ sql: "RELEASE", params: [] }); }
  };
  return { connect: async () => client, calls };
}

test("migration is one-time, transactional, and does not import leaderboard TP", async () => {
  const now = Date.UTC(2026, 11, 20);
  const pool = fakePool({ gameState: createInitialState(now), revision: 1 });
  const result = await migrateLegacySave(pool, identity, {
    coins: 900, lifetime: 1000, businesses: { kiosk: 2 }
  }, now);
  assert.equal(result.revision, 2);
  assert.equal(result.alreadyImported, false);
  assert.equal(result.state.coins, 300);
  assert.ok(pool.calls.some(call => call.sql.startsWith("INSERT INTO tycoon_save_migrations")));
  const saveUpdate = pool.calls.find(call => call.sql.startsWith("UPDATE tycoon_players"));
  assert.match(saveUpdate.sql, /leaderboard_eligible = FALSE/);
  assert.equal(pool.calls.at(-2).sql, "COMMIT");
  assert.equal(pool.calls.at(-1).sql, "RELEASE");
});

test("migration refuses a server save that already has progress", async () => {
  const now = Date.UTC(2026, 11, 20);
  const pool = fakePool({ gameState: { ...createInitialState(now), coins: 500 } });
  await assert.rejects(
    migrateLegacySave(pool, identity, { coins: 900, businesses: { kiosk: 2 } }, now),
    { code: "SAVE_MIGRATION_NOT_AVAILABLE" }
  );
  assert.ok(pool.calls.some(call => call.sql === "ROLLBACK"));
  assert.equal(pool.calls.some(call => call.sql.startsWith("INSERT INTO tycoon_save_migrations")), false);
});

test("a retry of the same migration is idempotent and a different save is rejected", async () => {
  const now = Date.UTC(2026, 11, 20);
  const raw = { coins: 900, businesses: { kiosk: 2 } };
  const hash = prepareLegacySaveImport(raw, now).sourceHash;
  const pool = fakePool({ gameState: { ...createInitialState(now), coins: 900, businesses: { ...createInitialState(now).businesses, kiosk: 2 }, lastAt: now }, revision: 1, priorHash: hash });
  const same = await migrateLegacySave(pool, identity, raw, now);
  assert.equal(same.alreadyImported, true);
  assert.equal(same.revision, 1);
  await assert.rejects(
    migrateLegacySave(pool, identity, { coins: 901, businesses: { kiosk: 2 } }, now),
    { code: "SAVE_ALREADY_MIGRATED" }
  );
});
