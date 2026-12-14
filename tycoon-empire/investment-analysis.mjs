export function calculateInvestmentPayback(cost, currentIncome, projectedIncome) {
  const price = Number(cost);
  const current = Number(currentIncome);
  const projected = Number(projectedIncome);
  if (!Number.isFinite(price) || price < 0 ||
      !Number.isFinite(current) || current < 0 ||
      !Number.isFinite(projected) || projected <= current) {
    return Object.freeze({ seconds: null, gainPerSecond: 0 });
  }
  const gainPerSecond = projected - current;
  const seconds = price / gainPerSecond;
  return Object.freeze({
    seconds: Number.isFinite(seconds) ? seconds : null,
    gainPerSecond
  });
}

export function formatPayback(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "—";
  if (seconds < 60) return "< 1 мин";
  if (seconds < 3600) return Math.ceil(seconds / 60) + " мин";
  if (seconds < 86400) return (seconds / 3600).toFixed(1) + " ч";
  if (seconds < 86400 * 30) return (seconds / 86400).toFixed(1) + " дн";
  return (seconds / (86400 * 30)).toFixed(1) + " мес";
}
