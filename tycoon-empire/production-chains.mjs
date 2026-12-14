export const PRODUCTION_CHAINS = Object.freeze([
  Object.freeze({
    id: "food",
    name: "Поставки для ресторанов",
    icon: "🥬",
    sourceId: "market",
    targetId: "restaurant",
    sourceName: "Мини-маркет",
    targetName: "Ресторан",
    description: "Розничная сеть обеспечивает рестораны товарами.",
    bonusPercent: 12,
    unitsPerSupplier: 3
  }),
  Object.freeze({
    id: "manufacturing",
    name: "Промышленное снабжение",
    icon: "⚙️",
    sourceId: "workshop",
    targetId: "factory",
    sourceName: "Мастерская",
    targetName: "Фабрика",
    description: "Мастерские поставляют детали для массового производства.",
    bonusPercent: 15,
    unitsPerSupplier: 3
  }),
  Object.freeze({
    id: "smart-city",
    name: "Умная инфраструктура",
    icon: "🌐",
    sourceId: "tech",
    targetId: "tower",
    sourceName: "IT-компания",
    targetName: "Бизнес-центр",
    description: "Цифровые системы повышают эффективность недвижимости.",
    bonusPercent: 14,
    unitsPerSupplier: 2
  }),
  Object.freeze({
    id: "aerospace",
    name: "Аэрокосмический кластер",
    icon: "🛰️",
    sourceId: "factory",
    targetId: "space",
    sourceName: "Фабрика",
    targetName: "Космическая корпорация",
    description: "Промышленная база снабжает космические проекты.",
    bonusPercent: 18,
    unitsPerSupplier: 2
  })
]);

function validOwnedCount(businesses, id) {
  const count = businesses && typeof businesses === "object" && !Array.isArray(businesses)
    ? businesses[id]
    : 0;
  return Number.isSafeInteger(count) && count > 0 ? count : 0;
}

export function calculateProductionChains(businesses = {}, research = {}) {
  const logisticsLevel = Number.isSafeInteger(research?.logistics) &&
    research.logistics >= 0 && research.logistics <= 3
    ? research.logistics
    : 0;
  const multipliers = Object.create(null);
  const items = PRODUCTION_CHAINS.map(chain => {
    const sourceOwned = validOwnedCount(businesses, chain.sourceId);
    const targetOwned = validOwnedCount(businesses, chain.targetId);
    const capacity = sourceOwned * (chain.unitsPerSupplier + logisticsLevel);
    const supplied = Math.min(targetOwned, capacity);
    const coverage = targetOwned > 0 ? supplied / targetOwned : 0;
    const effectiveBonusPercent = chain.bonusPercent * coverage;
    const active = sourceOwned > 0 && targetOwned > 0;
    if (active) {
      multipliers[chain.targetId] = (multipliers[chain.targetId] ?? 1)
        * (1 + effectiveBonusPercent / 100);
    }
    return Object.freeze({
      ...chain,
      active,
      sourceOwned,
      targetOwned,
      capacity,
      supplied,
      coverage,
      effectiveBonusPercent,
      progress: Number(sourceOwned > 0) + Number(targetOwned > 0)
    });
  });
  const activeCount = items.filter(item => item.active).length;
  return Object.freeze({
    items: Object.freeze(items),
    multipliers: Object.freeze({ ...multipliers }),
    activeCount,
    totalCount: PRODUCTION_CHAINS.length
  });
}

export function productionChainMultiplier(businesses, businessId, research = {}) {
  const result = calculateProductionChains(businesses, research);
  return result.multipliers[businessId] ?? 1;
}
