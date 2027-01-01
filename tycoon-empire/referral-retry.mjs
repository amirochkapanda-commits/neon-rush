export function shouldRetryReferralDesk({
  activeTab,
  sessionReady,
  inFlight,
  lastAttemptAt = 0,
  now = Date.now(),
  minimumIntervalMs = 30_000
} = {}) {
  if (activeTab !== "friends" || sessionReady !== true || inFlight === true) return false;
  if (!Number.isFinite(now) || !Number.isFinite(lastAttemptAt) ||
      !Number.isSafeInteger(minimumIntervalMs) || minimumIntervalMs < 0) return false;
  return lastAttemptAt <= 0 || now - lastAttemptAt >= minimumIntervalMs;
}
