export const ACHIEVEMENTS = Object.freeze([
  { id: "first", icon: "🌱", title: "Первые шаги", description: "Заработай первые 100 монет", metric: "lifetime", target: 100, unit: "◈", reward: 75 },
  { id: "owner", icon: "🏪", title: "Владелец бизнеса", description: "Купи 5 предприятий", metric: "businesses", target: 5, unit: "объектов", reward: 150 },
  { id: "million", icon: "💎", title: "Большие амбиции", description: "Заработай 10 000 монет", metric: "lifetime", target: 10000, unit: "◈", reward: 300 },
  { id: "magnate", icon: "👑", title: "Магнат", description: "Достигни 10 уровня", metric: "level", target: 10, unit: "ур.", reward: 750 },
  { id: "engineer", icon: "🧰", title: "Эффективный менеджер", description: "Улучши предприятия 3 раза", metric: "upgrades", target: 3, unit: "улучшений", reward: 250 },
  { id: "portfolio", icon: "🌐", title: "Диверсификация", description: "Владей 5 разными видами бизнеса", metric: "businessTypes", target: 5, unit: "видов", reward: 500 },
  { id: "researcher", icon: "🔬", title: "Инноватор", description: "Заверши 3 уровня корпоративных исследований", metric: "research", target: 3, unit: "уровней", reward: 300 }
]);

function safeCount(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0;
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
      return 1 + Math.floor(Math.log10(1 + Math.max(0, Number(state?.lifetime) || 0) / 1000) * 2.1);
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
