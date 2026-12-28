import { OFFLINE_CAP_HOURS } from "./offline-rules.mjs";

export function calculateInvestmentPayback(cost, currentIncome, projectedIncome, accrualHoursPerDay = OFFLINE_CAP_HOURS) {
  const price = Number(cost);
  const current = Number(currentIncome);
  const projected = Number(projectedIncome);
  const dailyHours = Number(accrualHoursPerDay);
  if (!Number.isFinite(price) || price < 0 ||
      !Number.isFinite(current) || current < 0 ||
      !Number.isFinite(projected) || projected <= current ||
      !Number.isFinite(dailyHours) || dailyHours <= 0 || dailyHours > 24) {
    return Object.freeze({ seconds: null, gainPerSecond: 0 });
  }
  const gainPerSecond = projected - current;
  // Convert productive accrual time into calendar time. The server caps each
  // gap between actions, not the whole calendar day. This default is therefore
  // an explicit one-session-per-day estimate, not a universal daily ceiling.
  const seconds = (price / gainPerSecond) * (24 / dailyHours);
  return Object.freeze({
    seconds: Number.isFinite(seconds) ? seconds : null,
    gainPerSecond
  });
}

export function formatPayback(seconds, locale = "ru") {
  if (!Number.isFinite(seconds) || seconds < 0) return "—";
  const english = locale === "en";
  if (seconds < 60) return english ? "< 1 min" : "< 1 мин";
  if (seconds < 3600) return english
    ? Math.ceil(seconds / 60) + " min"
    : Math.ceil(seconds / 60) + " мин";
  if (seconds < 86400) return english
    ? (seconds / 3600).toFixed(1) + " hr"
    : (seconds / 3600).toFixed(1) + " ч";
  if (seconds < 86400 * 30) return english
    ? (seconds / 86400).toFixed(1) + " days"
    : (seconds / 86400).toFixed(1) + " дн";
  return english
    ? (seconds / (86400 * 30)).toFixed(1) + " mo"
    : (seconds / (86400 * 30)).toFixed(1) + " мес";
}
