export const TAP_COOLDOWN_MS = 160;

export function isTapAllowed(lastTapAt, timestamp) {
  const now = Number(timestamp);
  if (!Number.isFinite(now) || now < 0) return false;

  const previous = Number(lastTapAt);
  if (!Number.isFinite(previous) || previous < 0) return true;

  return now - previous >= TAP_COOLDOWN_MS;
}
