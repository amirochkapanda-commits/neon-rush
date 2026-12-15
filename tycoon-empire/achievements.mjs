export const ACHIEVEMENTS = Object.freeze([
  { id: "first", icon: "🌱", title: "Первые шаги", description: "Заработай первые 100 монет", metric: "lifetime", target: 100, unit: "◈", reward: 75 },
  { id: "first-business", icon: "🏪", title: "Первое предприятие", description: "Купи своё первое предприятие", metric: "businesses", target: 1, unit: "объект", reward: 50 },
  { id: "owner", icon: "🏬", title: "Владелец бизнеса", description: "Купи 5 предприятий", metric: "businesses", target: 5, unit: "объектов", reward: 150 },
  { id: "million", icon: "💎", title: "Большие амбиции", description: "Заработай 10 000 монет", metric: "lifetime", target: 10000, unit: "◈", reward: 300 },
  { id: "magnate", icon: "👑", title: "Магнат", description: "Достигни 10 уровня", metric: "level", target: 10, unit: "ур.", reward: 750 },
  { id: "first-upgrade", icon: "🛠️", title: "Первое улучшение", description: "Улучши любое предприятие", metric: "upgrades", target: 1, unit: "улучшение", reward: 100 },
  { id: "engineer", icon: "🧰", title: "Эффективный менеджер", description: "Улучши предприятия 3 раза", metric: "upgrades", target: 3, unit: "улучшений", reward: 250 },
  { id: "first-research", icon: "🧪", title: "Любознательный ум", description: "Открой первый уровень исследования", metric: "research", target: 1, unit: "уровень", reward: 100 },
  { id: "portfolio", icon: "🌐", title: "Диверсификация", description: "Владей 5 разными видами бизнеса", metric: "businessTypes", target: 5, unit: "видов", reward: 500 },
  { id: "researcher", icon: "🔬", title: "Инноватор", description: "Заверши 3 уровня корпоративных исследований", metric: "research", target: 3, unit: "уровней", reward: 300 },
  { id: "week-streak", icon: "📅", title: "Неделя дисциплины", description: "Забирай ежедневную награду 7 дней подряд", metric: "streak", target: 7, unit: "дней", reward: 400 }
]);

function safeValue(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, number)) : 0;
}

function safeCount(value) {
  return Math.floor(safeValue(value));
}

export function calculatePlayerLevel(lifetime) {
  return 1 + Math.floor(Math.log10(1 + safeValue(lifetime) / 1000) * 2.1);
}

export function getPlayerLevelProgress(lifetime) {
  const total = safeValue(lifetime);
  const level = calculatePlayerLevel(total);
  const thresholdFor = targetLevel => targetLevel <= 1
    ? 0
    : 1000 * (10 ** ((targetLevel - 1) / 2.1) - 1);
  const currentThreshold = thresholdFor(level);
  const nextThreshold = thresholdFor(level + 1);
  const required = Math.max(1, nextThreshold - currentThreshold);
  const current = Math.min(required, Math.max(0, total - currentThreshold));
  return {
    level,
    current,
    required,
    remaining: Math.max(0, nextThreshold - total),
    percent: Math.min(100, Math.max(0, current / required * 100))
  };
}

function readMetric(state, metric) {
  const businesses = state?.businesses && typeof state.businesses === "object" ? state.businesses : {};
  const upgrades = state?.upgrades && typeof state.upgrades === "object" ? state.upgrades : {};
  const research = state?.research && typeof state.research === "object" ? state.research : {};

  switch (metric) {
    case "lifetime":
      return Math.max(0, Number(state?.lifetime) || 0);
    case "businesses":
      return Object.values(businesses).reduce((total, value) => total + safeCount(value), 0);
    case "level":
      return calculatePlayerLevel(state?.lifetime);
    case "streak":
      return Math.min(365, safeCount(state?.streak));
    case "upgrades":
      return Object.values(upgrades).reduce((total, value) => total + safeCount(value), 0);
    case "businessTypes":
      return Object.values(businesses).filter(value => safeCount(value) > 0).length;
    case "research":
      return Object.values(research).reduce((total, value) => total + safeCount(value), 0);
    default:
      return 0;
  }
}

export function getAchievementProgress(state, id) {
  const achievement = ACHIEVEMENTS.find(item => item.id === id);
  if (!achievement) return null;
  const current = readMetric(state, achievement.metric);
  return {
    current,
    target: achievement.target,
    unlocked: current >= achievement.target,
    progress: Math.min(current, achievement.target),
    unit: achievement.unit
  };
}
