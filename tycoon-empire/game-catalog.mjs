import { REFERRAL_BUSINESSES } from "./referral-businesses.mjs?v=0.1.2";

export const BUSINESS_CATALOG = Object.freeze([
  { id: "kiosk", name: "Кофейный киоск", icon: "☕", base: 20, incomePerHour: 6, unlock: 1, desc: "Первый шаг в большом бизнесе" },
  { id: "market", name: "Мини-маркет", icon: "🛒", base: 75, incomePerHour: 8, unlock: 2, desc: "Ежедневный поток покупателей" },
  { id: "workshop", name: "Мастерская", icon: "🔧", base: 260, incomePerHour: 28, unlock: 3, desc: "Производство и первые контракты" },
  { id: "restaurant", name: "Ресторан", icon: "🍽️", base: 950, incomePerHour: 105, unlock: 5, desc: "Сервис, кухня и постоянные гости" },
  { id: "factory", name: "Фабрика", icon: "🏭", base: 3600, incomePerHour: 380, unlock: 7, desc: "Масштабное производство" },
  { id: "tech", name: "IT-компания", icon: "💻", base: 14000, incomePerHour: 1350, unlock: 10, desc: "Технологии и цифровые продукты" },
  { id: "tower", name: "Бизнес-центр", icon: "🏙️", base: 56000, incomePerHour: 4800, unlock: 13, desc: "Недвижимость в центре города" },
  { id: "space", name: "Космическая корпорация", icon: "🚀", base: 220000, incomePerHour: 16000, unlock: 16, desc: "Выход на совершенно новый уровень" },
  ...REFERRAL_BUSINESSES
].map(item => Object.freeze(item)));

export const RESEARCH_CATALOG = Object.freeze([
  { id: "automation", name: "Автоматизация", icon: "⚙️", desc: "Оптимизируй процессы во всех предприятиях.", effect: "+10% к пассивному доходу за уровень", base: 180, max: 3, unlock: 3 },
  { id: "marketing", name: "Маркетинг", icon: "📣", desc: "Привлекай клиентов и усиливай активный заработок.", effect: "+1 ◈ за нажатие за уровень", base: 100, max: 3, unlock: 2 },
  { id: "logistics", name: "Логистика", icon: "🚚", desc: "Увеличивай пропускную способность производственных цепочек.", effect: "+1 поставка на поставщика за уровень", base: 260, max: 3, unlock: 4 },
  { id: "power", name: "Энергосистема", icon: "🔋", desc: "Ускоряй восстановление энергии между игровыми сессиями.", effect: "+0,1 энергии в секунду за уровень", base: 120, max: 3, unlock: 2 }
].map(item => Object.freeze(item)));
