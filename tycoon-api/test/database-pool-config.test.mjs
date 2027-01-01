import test from "node:test";
import assert from "node:assert/strict";
import { createDatabasePoolConfig, POOL_LIMITS } from "../database-pool-config.mjs";

test("database pool config applies bounded connection and query lifetimes", () => {
  const config = createDatabasePoolConfig({ connectionString: "postgres://game/db" });
  assert.equal(config.connectionString, "postgres://game/db");
  assert.deepEqual({
    max: config.max,
    idleTimeoutMillis: config.idleTimeoutMillis,
    connectionTimeoutMillis: config.connectionTimeoutMillis,
    statement_timeout: config.statement_timeout,
    query_timeout: config.query_timeout,
    lock_timeout: config.lock_timeout,
    idle_in_transaction_session_timeout: config.idle_in_transaction_session_timeout
  }, POOL_LIMITS);
  assert.ok(config.lock_timeout < config.statement_timeout);
  assert.ok(config.statement_timeout < config.query_timeout);
});

test("database pool enables certificate-verified TLS only when requested", () => {
  const plain = createDatabasePoolConfig({ connectionString: "postgres://game/db" });
  const tls = createDatabasePoolConfig({ connectionString: "postgres://game/db", sslEnabled: true });
  assert.equal(Object.hasOwn(plain, "ssl"), false);
  assert.deepEqual(tls.ssl, { rejectUnauthorized: true });
});

test("database pool config rejects missing connection strings and invalid TLS flags", () => {
  assert.throws(() => createDatabasePoolConfig(), TypeError);
  assert.throws(() => createDatabasePoolConfig({ connectionString: "  " }), TypeError);
  assert.throws(() => createDatabasePoolConfig({ connectionString: "postgres://game/db", sslEnabled: "true" }), TypeError);
});
