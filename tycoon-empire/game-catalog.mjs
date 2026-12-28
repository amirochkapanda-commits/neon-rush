import { REFERRAL_BUSINESSES } from "./referral-businesses.mjs?v=0.1.1";

export const BUSINESS_CATALOG = Object.freeze([
  { id: "kiosk", name: "Кофейный киоск", icon: "☕", base: 25, rate: 0.35, unlock: 1, desc: "Первый шаг в большом бизнесе" },
  { id: "market", name: "Мини-маркет", icon: "🛒", base: 140, rate: 1.5, unlock: 1, desc: "Ежедневный поток покупателей" },
  { id: "workshop", name: "Мастерская", icon: "🔧", base: 780, rate: 8, unlock: 2, desc: "Производство и первые контракты" },
  { id: "restaurant", name: "Ресторан", icon: "🍽️", base: 4200, rate: 39, unlock: 3, desc: "Сервис, кухня и постоянные гости" },
  { id: "factory", name: "Фабрика", icon: "🏭", base: 23000, rate: 220, unlock: 5, desc: "Масштабное производство" },
  { id: "tech", name: "IT-компания", icon: "💻", base: 125000, rate: 1250, unlock: 7, desc: "Технологии и цифровые продукты" },
  { id: "tower", name: "Бизнес-центр", icon: "🏙️", base: 680000, rate: 6900, unlock: 10, desc: "Недвижимость в центре города" },
  { id: "space", name: "Космическая корпорация", icon: "🚀", base: 3800000, rate: 42000, unlock: 13, desc: "Выход на совершенно новый уровень" },
  ...REFERRAL_BUSINESSES
].map(item => Object.freeze(item)));

export const RESEARCH_CATALOG = Object.freeze([
  { id: "automation", name: "Автоматизация", icon: "⚙️", desc: "Оптимизируй процессы во всех предприятиях.", effect: "+10% к пассивному доходу за уровень", base: 500, max: 3, unlock: 3 },
  { id: "marketing", name: "Маркетинг", icon: "📣", desc: "Привлекай клиентов и усиливай активный заработок.", effect: "+2 ◈ за нажатие за уровень", base: 350, max: 3, unlock: 2 },
  { id: "logistics", name: "Логистика", icon: "🚚", desc: "Увеличивай пропускную способность производственных цепочек.", effect: "+1 поставка на поставщика за уровень", base: 700, max: 3, unlock: 4 },
  { id: "power", name: "Энергосистема", icon: "🔋", desc: "Ускоряй восстановление энергии между игровыми сессиями.", effect: "+2 энергии в секунду за уровень", base: 600, max: 3, unlock: 2 }
].map(item => Object.freeze(item)));
