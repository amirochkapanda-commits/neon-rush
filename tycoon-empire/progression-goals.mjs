function safeCount(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(number))) : 0;
}

/** Legacy helper retained for callers that only need the next unopened enterprise. */
export function findNextAvailableBusiness(catalog, {
  level,
  businesses,
  referralCount = 0
} = {}) {
  if (!Array.isArray(catalog)) return null;
  const currentLevel = safeCount(level);
  const verifiedReferrals = safeCount(referralCount);
  const owned = businesses && typeof businesses === "object" && !Array.isArray(businesses) ? businesses : {};

  return catalog.find(item => {
    if (!item || typeof item.id !== "string" || !item.id) return false;
    return currentLevel >= safeCount(item.unlock)
      && safeCount(owned[item.id]) === 0
      && verifiedReferrals >= safeCount(item.referralRequired);
  }) ?? null;
}

/**
 * Compare all eligible purchases (including another copy of an owned business)
 * and all available upgrades by payback time. The caller supplies the same
 * portfolio-income calculation used by the game engine.
 */
export function rankInvestmentCandidates(catalog, {
  level,
  businesses,
  upgrades,
  referralCount = 0,
  purchaseCost,
  upgradeCost,
  incomeFor,
  accrualHoursPerDay = 5
} = {}) {
  if (!Array.isArray(catalog) || typeof purchaseCost !== "function" ||
      typeof upgradeCost !== "function" || typeof incomeFor !== "function" ||
      !Number.isFinite(accrualHoursPerDay) || accrualHoursPerDay <= 0 || accrualHoursPerDay > 24) return [];

  const currentLevel = safeCount(level);
  const verifiedReferrals = safeCount(referralCount);
  const currentBusinesses = businesses && typeof businesses === "object" && !Array.isArray(businesses) ? businesses : {};
  const currentUpgrades = upgrades && typeof upgrades === "object" && !Array.isArray(upgrades) ? upgrades : {};
  const before = Number(incomeFor(currentBusinesses, currentUpgrades));
  if (!Number.isFinite(before) || before < 0) return [];

  const candidates = [];
  const addCandidate = (type, item, cost, projectedIncome) => {
    const price = Number(cost);
    const after = Number(projectedIncome);
    const gainPerSecond = after - before;
    if (!Number.isSafeInteger(price) || price <= 0 ||
        !Number.isFinite(after) || gainPerSecond <= 0) return;
    // Estimate calendar payback using an explicit session-frequency assumption.
    // The server caps each idle gap, not the sum of all idle gaps in one day.
    const paybackSeconds = (price / gainPerSecond) * (24 / accrualHoursPerDay);
    if (!Number.isFinite(paybackSeconds) || paybackSeconds <= 0) return;
    candidates.push(Object.freeze({
      type, id: item.id, cost: price, gainPerSecond,
      gainPerHour: gainPerSecond * 3600, paybackSeconds
    }));
  };

  for (const item of catalog) {
    if (!item || typeof item.id !== "string" || !item.id ||
        currentLevel < safeCount(item.unlock) ||
        verifiedReferrals < safeCount(item.referralRequired)) continue;

    const count = safeCount(currentBusinesses[item.id]);
    const nextBusinesses = { ...currentBusinesses, [item.id]: count + 1 };
    addCandidate("buy", item, purchaseCost(item), incomeFor(nextBusinesses, currentUpgrades));

    const tier = safeCount(currentUpgrades[item.id]);
    if (count > 0 && tier < 5) {
      const nextUpgrades = { ...currentUpgrades, [item.id]: tier + 1 };
      addCandidate("upgrade", item, upgradeCost(item), incomeFor(currentBusinesses, nextUpgrades));
    }
  }

  candidates.sort((a, b) =>
    a.paybackSeconds - b.paybackSeconds ||
    a.cost - b.cost ||
    a.id.localeCompare(b.id) ||
    a.type.localeCompare(b.type)
  );
  return Object.freeze(candidates);
}
