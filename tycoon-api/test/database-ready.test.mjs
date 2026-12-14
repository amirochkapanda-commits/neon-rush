import test from "node:test";
import assert from "node:assert/strict";
import { createDatabaseReadiness } from "../database-ready.mjs";

test("database readiness stays disabled without a configured pool", async () => {
  let schemaReads = 0;
  const readiness = createDatabaseReadiness({
    pool: null,
    readSchema: async () => { schemaReads += 1; return "SELECT 1"; }
  });

  assert.equal(await readiness.ensureReady(), false);
  assert.equal(readiness.isReady(), false);
  assert.equal(schemaReads, 0);
});

test("database connection failures are retried after the cooldown", async () => {
  let timestamp = 100;
  let queries = 0;
  const pool = {
    async query() {
      queries += 1;
      if (queries === 1) throw new Error("temporary database outage");
      return { rows: [] };
    }
  };
  const readiness = createDatabaseReadiness({
    pool,
    readSchema: async () => "SELECT 1",
    retryMs: 5_000,
    now: () => timestamp
  });

  assert.equal(await readiness.ensureReady(), false);
  assert.equal(readiness.isReady(), false);
  assert.equal(queries, 1);

  timestamp += 4_999;
  assert.equal(await readiness.ensureReady(), false);
  assert.equal(queries, 1);

  timestamp += 1;
  assert.equal(await readiness.ensureReady(), true);
  assert.equal(readiness.isReady(), true);
  assert.equal(queries, 3);
});

test("concurrent readiness checks share one schema initialization", async () => {
  let queries = 0;
  let resolveQuery;
  const gate = new Promise(resolve => { resolveQuery = resolve; });
  const pool = {
    async query() {
      queries += 1;
      if (queries === 1) await gate;
      return { rows: [] };
    }
  };
  const readiness = createDatabaseReadiness({
    pool,
    readSchema: async () => "CREATE TABLE test_table(id int)"
  });

  const first = readiness.ensureReady();
  const second = readiness.ensureReady();
  await Promise.resolve();
  assert.equal(queries, 1);
  resolveQuery();
  assert.deepEqual(await Promise.all([first, second]), [true, true]);
  assert.equal(queries, 2);
});

test("pool error invalidates readiness and permits an immediate recheck", async () => {
  let queries = 0;
  const pool = { async query() { queries += 1; return { rows: [] }; } };
  const readiness = createDatabaseReadiness({
    pool,
    readSchema: async () => "SELECT 1",
    retryMs: 60_000
  });

  assert.equal(await readiness.ensureReady(), true);
  readiness.markUnavailable();
  assert.equal(readiness.isReady(), false);
  assert.equal(await readiness.ensureReady(), true);
  assert.equal(queries, 4);
});
