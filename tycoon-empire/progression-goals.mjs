function safeCount(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0;
}

/**
 * Select the first unowned enterprise the player can actually purchase in
 * principle. Referral-gated businesses must not be suggested before their
 * verified referral requirement is met.
 */
export function findNextAvailableBusiness(catalog, {
  level,
  businesses,
  referralCount = 0
} = {}) {
  if (!Array.isArray(catalog)) return null;
  const currentLevel = safeCount(level);
  const verifiedReferrals = safeCount(referralCount);
  const owned = businesses && typeof businesses === "object" && !Array.isArray(businesses)
    ? businesses
    : {};

  return catalog.find(item => {
    if (!item || typeof item.id !== "string" || !item.id) return false;
    const requiredLevel = safeCount(item.unlock);
    const requiredReferrals = safeCount(item.referralRequired);
    return currentLevel >= requiredLevel
      && safeCount(owned[item.id]) === 0
      && verifiedReferrals >= requiredReferrals;
  }) ?? null;
}
