import { getTodayElapsedMs } from "./daily-rules.mjs";

export function calculatePassiveAccrual(rate, now, lastAt, capHours = 14) {
  const safeRate = Number.isFinite(Number(rate)) ? Math.max(0, Number(rate)) : 0;
  const currentTime = Number(now);
  const previousTime = Number(lastAt);
  const safeCap = Number.isFinite(Number(capHours)) ? Math.max(0, Number(capHours)) : 0;
  if (!Number.isFinite(currentTime) || !Number.isFinite(previousTime)) {
    return { elapsedMs: 0, todayElapsedMs: 0, earned: 0, dailyEarned: 0 };
  }
  const elapsedMs = Math.max(0, Math.min(safeCap * 60 * 60 * 1000, currentTime - previousTime));
  const todayElapsedMs = getTodayElapsedMs(currentTime, elapsedMs);
  return {
    elapsedMs,
    todayElapsedMs,
    earned: safeRate * elapsedMs / 1000,
    dailyEarned: safeRate * todayElapsedMs / 1000
  };
}
