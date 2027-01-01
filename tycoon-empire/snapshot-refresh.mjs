export function createSnapshotRefreshCoordinator({
  isReady,
  refresh,
  onSuccess = () => {},
  onFailure = () => {},
  now = Date.now
} = {}) {
  if (typeof isReady !== "function") throw new TypeError("isReady must be a function");
  if (typeof refresh !== "function") throw new TypeError("refresh must be a function");
  if (typeof onSuccess !== "function" || typeof onFailure !== "function") {
    throw new TypeError("refresh callbacks must be functions");
  }
  if (typeof now !== "function") throw new TypeError("now must be a function");

  let inFlight = false;
  let forcePending = false;
  let failureCount = 0;
  let nextAllowedAt = 0;
  let lastSuccessAt = 0;

  function request({ force = false } = {}) {
    if (!isReady()) return false;
    if (inFlight) {
      if (force) forcePending = true;
      return false;
    }
    if (!force && now() < nextAllowedAt) return false;

    inFlight = true;
    void Promise.resolve()
      .then(() => refresh())
      .then(result => {
        lastSuccessAt = now();
        failureCount = 0;
        nextAllowedAt = 0;
        try { onSuccess(result); } catch { /* A UI callback must not reclassify a successful server read as a network failure. */ }
      })
      .catch(error => {
        failureCount = Math.min(7, failureCount + 1);
        nextAllowedAt = now() + Math.min(60000, 1000 * Math.pow(2, failureCount - 1));
        try { onFailure(error); } catch { /* UI feedback must not break refresh scheduling. */ }
      })
      .finally(() => {
        inFlight = false;
        if (forcePending) {
          forcePending = false;
          request({ force: true });
        }
      });
    return true;
  }

  return Object.freeze({
    request,
    reset() {
      failureCount = 0;
      nextAllowedAt = 0;
    },
    getState() {
      return Object.freeze({ inFlight, forcePending, failureCount, nextAllowedAt, lastSuccessAt });
    }
  });
}
