export const BUSINESS_SYNERGIES = Object.freeze([
  Object.freeze({
    id: "commerce",
    name: "Единая торговая сеть",
    icon: "🛍️",
    businessIds: Object.freeze(["kiosk", "market", "restaurant"]),
    percentPerAdditionalType: 4,
    maxPercent: 8,
    description: "Кофейни, магазины и рестораны используют общую клиентскую сеть."
  }),
  Object.freeze({
    id: "production",
    name: "Производственная цепочка",
    icon: "🏭",
    businessIds: Object.freeze(["workshop", "factory"]),
    percentPerAdditionalType: 6,
    maxPercent: 6,
    description: "Мастерская обеспечивает фабрику разработками и комплектующими."
  }),
  Object.freeze({
    id: "innovation",
    name: "Технологическая экосистема",
    icon: "🧠",
    businessIds: Object.freeze(["tech", "tower", "space"]),
    percentPerAdditionalType: 4,
    maxPercent: 8,
    description: "IT, недвижимость и космические проекты развивают общую инфраструктуру."
  }),
  Object.freeze({
    id: "referral-network",
    name: "Партнёрская сеть",
    icon: "🤝",
    businessIds: Object.freeze(["partner_pavilion", "logistics_center", "commerce_tower", "global_hub", "empire_headquarters"]),
    percentPerAdditionalType: 0.75,
    maxPercent: 3,
    description: "Предприятия партнёрской сети усиливают общий пассивный доход."
  })
]);

function safeOwnedCount(value) {
  const count = Number(value);
  return Number.isSafeInteger(count) && count > 0 ? count : 0;
}

export function calculateBusinessSynergies(businesses = {}) {
  const source = businesses && typeof businesses === "object" && !Array.isArray(businesses)
    ? businesses
    : {};
  const items = BUSINESS_SYNERGIES.map(synergy => {
    const ownedTypes = synergy.businessIds.filter(id => safeOwnedCount(source[id]) > 0).length;
    const bonusPercent = ownedTypes < 2
      ? 0
      : Math.min(synergy.maxPercent, (ownedTypes - 1) * synergy.percentPerAdditionalType);
    return Object.freeze({
      id: synergy.id,
      name: synergy.name,
      icon: synergy.icon,
      description: synergy.description,
      ownedTypes,
      totalTypes: synergy.businessIds.length,
      active: bonusPercent > 0,
      bonusPercent
    });
  });
  const totalBonusPercent = items.reduce((sum, item) => sum + item.bonusPercent, 0);
  return Object.freeze({
    items: Object.freeze(items),
    totalBonusPercent,
    multiplier: 1 + totalBonusPercent / 100
  });
}
