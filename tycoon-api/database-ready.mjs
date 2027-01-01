export function createDatabaseReadiness({
  pool,
  readSchema,
  retryMs = 5_000,
  now = () => Date.now(),
  onReady = () => {},
  onError = () => {}
}) {
  if (!Number.isSafeInteger(retryMs) || retryMs < 0) {
    throw new TypeError("retryMs must be a non-negative safe integer");
  }
  if (typeof now !== "function" || typeof readSchema !== "function") {
    throw new TypeError("now and readSchema must be functions");
  }

  let ready = false;
  let inFlight = null;
  let nextRetryAt = 0;

  async function ensureReady() {
    if (!pool) return false;
    if (ready) return true;
    if (inFlight) return inFlight;

    const timestamp = now();
    if (!Number.isFinite(timestamp)) throw new TypeError("now must return a finite timestamp");
    if (timestamp < nextRetryAt) return false;

    nextRetryAt = timestamp + retryMs;
    inFlight = (async () => {
      try {
        const schema = await readSchema();
        await pool.query(schema);
        await pool.query("SELECT 1");
        ready = true;
        onReady();
        return true;
      } catch (error) {
        ready = false;
        onError(error);
        return false;
      } finally {
        inFlight = null;
      }
    })();

    return inFlight;
  }

  function markUnavailable() {
    ready = false;
    nextRetryAt = 0;
  }

  return Object.freeze({
    ensureReady,
    markUnavailable,
    isReady: () => ready
  });
}
