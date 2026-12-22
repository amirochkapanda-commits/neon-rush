export function isTapAllowed(_lastTapAt, timestamp) {
  const now = Number(timestamp);
  return Number.isSafeInteger(now) && now >= 0;
}
