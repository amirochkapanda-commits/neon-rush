const DAY_MS = 86_400_000;
// One shared definition keeps client progress and server-authoritative claims aligned.
export const DAILY_QUESTS = Object.freeze([
  Object.freeze({ id: "tap10", target: 10, reward: 5 }),
  Object.freeze({ id: "buy3", target: 3, reward: 15 }),
  Object.freeze({ id: "upgrade1", target: 1, reward: 15 }),
  Object.freeze({ id: "earn500", target: 250, reward: 10 })
]);

export const MAX_DATE_TIMESTAMP = 8_640_000_000_000_000;

export function utcDate(timestamp = Date.now()) {
  const value = Number(timestamp);
  if (!Number.isFinite(value)) throw new TypeError("timestamp must be finite");
  return new Date(value).toISOString().slice(0, 10);
}

export function isUtcDateKey(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function getDailyStreak(lastDailyClaim, streak, timestamp = Date.now()) {
  const today = utcDate(timestamp);
  const current = Number.isFinite(Number(streak))
    ? Math.min(365, Math.max(0, Math.floor(Number(streak))))
    : 0;
  if (lastDailyClaim === today) return Math.max(1, current);
  if (lastDailyClaim === utcDate(timestamp - DAY_MS)) return Math.min(365, current + 1);
  return 1;
}

export function getDailyRewardInfo(streak) {
  const value = Number.isFinite(Number(streak)) ? Math.max(1, Math.floor(Number(streak))) : 1;
  const cycleDay = ((value - 1) % 7) + 1;
  const baseReward = 10 + Math.min(5, Math.max(0, cycleDay - 1)) * 3;
  const milestoneBonus = value === 14 ? 30 : value === 30 ? 60 : 0;
  return Object.freeze({
    streak: value,
    cycleDay,
    baseReward,
    milestoneBonus,
    reward: baseReward + milestoneBonus
  });
}

export function getDailyReward(streak) {
  return getDailyRewardInfo(streak).reward;
}

export function getTodayElapsedMs(timestamp, elapsedMs) {
  const now = Number(timestamp);
  const elapsed = Number(elapsedMs);
  if (!Number.isFinite(now) || !Number.isFinite(elapsed) || elapsed <= 0) return 0;
  const dayStart = Date.parse(utcDate(now) + "T00:00:00.000Z");
  return Math.max(0, Math.min(elapsed, now - dayStart));
}


/**
 * Preserve a valid saved timestamp even when the device/server clock moves
 * backwards. Clamping future timestamps to "now" can credit the same interval
 * twice when the clock catches up.
 */
export function sanitizeSavedTimestamp(value, fallback = 0) {
  const fallbackValue = Number(fallback);
  const safeFallback = Number.isSafeInteger(fallbackValue) && fallbackValue >= 0
    ? fallbackValue
    : 0;
  const timestamp = Number(value);
  if (!Number.isSafeInteger(timestamp) || timestamp <= 0 || timestamp > MAX_DATE_TIMESTAMP) return safeFallback;
  return timestamp;
}
