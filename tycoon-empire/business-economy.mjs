const MAX_SAFE = Number.MAX_SAFE_INTEGER;
export const BUSINESS_COST_GROWTH = 1.75;
export const BUSINESS_UNLOCK_COST_GROWTH = 1.6;

function safeCount(value, maximum = MAX_SAFE) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.min(maximum, Math.max(0, Math.floor(number)));
}

export function boundedGameCost(value) {
  if (!Number.isFinite(value) || value >= MAX_SAFE) return MAX_SAFE;
  return Math.max(1, Math.ceil(value));
}

export function businessCost(state, item) {
  const owned = safeCount(state?.businesses?.[item?.id]);
  const unlockTier = Math.max(0, safeCount(item?.unlock) - 1);
  return boundedGameCost(item.base * Math.pow(BUSINESS_UNLOCK_COST_GROWTH, unlockTier) * Math.pow(BUSINESS_COST_GROWTH, owned));
}

export function businessUpgradeCost(state, item) {
  const owned = safeCount(state?.businesses?.[item?.id]);
  const tier = safeCount(state?.upgrades?.[item?.id], 5);
  const unlockTier = Math.max(0, safeCount(item?.unlock) - 1);
  return boundedGameCost(item.base * Math.pow(BUSINESS_UNLOCK_COST_GROWTH, unlockTier) * (0.9 + owned * 0.45) * Math.pow(2.05, tier));
}

export function researchCost(state, item) {
  const level = safeCount(state?.research?.[item?.id], item?.max ?? 0);
  return boundedGameCost(item.base * Math.pow(2.4, level));
}
