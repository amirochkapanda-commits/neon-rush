export const BUSINESS_DOCTRINES = Object.freeze([
  Object.freeze({
    id: "consumer",
    name: "Потребительская империя",
    icon: "🛍️",
    description: "Ставка на повседневный спрос, сервис и розничную сеть.",
    businessIds: Object.freeze(["kiosk", "market", "restaurant"]),
    bonusPercent: 14
  }),
  Object.freeze({
    id: "industrial",
    name: "Промышленный концерн",
    icon: "🏭",
    description: "Ставка на мастерские, производство и масштабирование.",
    businessIds: Object.freeze(["workshop", "factory"]),
    bonusPercent: 17
  }),
  Object.freeze({
    id: "innovation",
    name: "Технологический холдинг",
    icon: "🧠",
    description: "Ставка на IT, инфраструктуру и передовые проекты.",
    businessIds: Object.freeze(["tech", "tower", "space"]),
    bonusPercent: 20
  })
]);

export function getBusinessDoctrine(id) {
  return BUSINESS_DOCTRINES.find(item => item.id === id) ?? null;
}

export function canChooseBusinessDoctrine(id, businesses = {}, level = 0) {
  const doctrine = getBusinessDoctrine(id);
  if (!doctrine || !Number.isSafeInteger(level) || level < 5) return false;
  const source = businesses && typeof businesses === "object" && !Array.isArray(businesses) ? businesses : {};
  return doctrine.businessIds.some(key => {
    const count = Number(source[key]);
    return Number.isSafeInteger(count) && count > 0;
  });
}

export function businessDoctrineMultiplier(doctrineId, businessId) {
  const doctrine = getBusinessDoctrine(doctrineId);
  return doctrine && doctrine.businessIds.includes(businessId)
    ? 1 + doctrine.bonusPercent / 100
    : 1;
}
