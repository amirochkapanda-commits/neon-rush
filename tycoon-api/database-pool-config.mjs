const POOL_LIMITS = Object.freeze({
  max: 5,
  idleTimeoutMillis: 10_000,
  connectionTimeoutMillis: 5_000,
  statement_timeout: 10_000,
  query_timeout: 12_000,
  lock_timeout: 5_000,
  idle_in_transaction_session_timeout: 15_000
});

export function createDatabasePoolConfig({ connectionString, sslEnabled = false } = {}) {
  if (typeof connectionString !== "string" || connectionString.trim().length === 0) {
    throw new TypeError("connectionString must be a non-empty string");
  }
  if (typeof sslEnabled !== "boolean") {
    throw new TypeError("sslEnabled must be a boolean");
  }

  return {
    connectionString: connectionString.trim(),
    ...POOL_LIMITS,
    ...(sslEnabled ? { ssl: { rejectUnauthorized: true } } : {})
  };
}

export { POOL_LIMITS };
