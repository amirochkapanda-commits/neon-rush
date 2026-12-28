import { ACHIEVEMENTS, calculatePlayerLevel, getAchievementProgress } from "../tycoon-empire/achievements.mjs";
import { getDailyReward, getDailyStreak, getTodayElapsedMs, isUtcDateKey, MAX_DATE_TIMESTAMP, sanitizeSavedTimestamp, utcDate } from "../tycoon-empire/daily-rules.mjs";
import { calculateBusinessSynergies } from "../tycoon-empire/business-synergies.mjs";
import { BUSINESS_DOCTRINES, canChooseBusinessDoctrine, businessDoctrineMultiplier } from "../tycoon-empire/business-doctrines.mjs";
import { calculateProductionChains } from "../tycoon-empire/production-chains.mjs";
import { RESOURCE_NETWORKS, calculateResourceCoverage, resourceAdjustedChainMultiplier, sanitizeResources, simulateResourceEconomy, warehouseCapacity } from "../tycoon-empire/resource-economy.mjs";
import { calculateResourceTrade, MAX_RESOURCE_TRADE } from "../tycoon-empire/resource-market.mjs";
import { OFFLINE_CAP_HOURS } from "../tycoon-empire/offline-rules.mjs";
import { REFERRAL_BUSINESSES } from "../tycoon-empire/referral-businesses.mjs";

export const BUSINESS_CATALOG = Object.freeze([
  { id: "kiosk", name: "Кофейный киоск", base: 25, rate: 0.35, unlock: 1 },
  { id: "market", name: "Мини-маркет", base: 140, rate: 1.5, unlock: 1 },
  { id: "workshop", name: "Мастерская", base: 780, rate: 8, unlock: 2 },
  { id: "restaurant", name: "Ресторан", base: 4200, rate: 39, unlock: 3 },
  { id: "factory", name: "Фабрика", base: 23000, rate: 220, unlock: 5 },
  { id: "tech", name: "IT-компания", base: 125000, rate: 1250, unlock: 7 },
  { id: "tower", name: "Бизнес-центр", base: 680000, rate: 6900, unlock: 10 },
  { id: "space", name: "Космическая корпорация", base: 3800000, rate: 42000, unlock: 13 },
  ...REFERRAL_BUSINESSES
]);

export const RESEARCH_CATALOG = Object.freeze([
  { id: "automation", name: "Автоматизация", base: 500, max: 3, unlock: 3 },
  { id: "marketing", name: "Маркетинг", base: 350, max: 3, unlock: 2 },
  { id: "logistics", name: "Логистика", base: 700, max: 3, unlock: 4 },
  { id: "power", name: "Энергосистема", base: 600, max: 3, unlock: 2 }
]);

export const DAILY_QUESTS = Object.freeze([
  { id: "tap10", target: 10, reward: 40 },
  { id: "buy3", target: 3, reward: 100 },
  { id: "upgrade1", target: 1, reward: 125 },
  { id: "research1", target: 1, reward: 150 },
  { id: "earn500", target: 500, reward: 75 }
]);

const MAX_SAFE = Number.MAX_SAFE_INTEGER;
const DAY_MS = 24 * 60 * 60 * 1000;

// Energy is server-owned. A generous reserve keeps short sessions uninterrupted.
export const ENERGY_CAPACITY = 10_000;
export const ENERGY_REGEN_PER_SECOND = 10;
export const ENERGY_REGEN_PER_POWER_LEVEL = 2;
export const TAP_ENERGY_COST = 1;

export class GameError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = "GameError";
    this.code = code;
    this.status = status;
  }
}

export { utcDate } from "../tycoon-empire/daily-rules.mjs";

function safeNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.min(MAX_SAFE, Math.max(0, number));
}


function emptyDaily(timestamp) {
  return { date: utcDate(timestamp), taps: 0, buys: 0, upgrades: 0, researches: 0, earned: 0, claimed: false, quests: {} };
}

export function createInitialState(timestamp = Date.now()) {
  return {
    coins: 100, lifetime: 0, taps: 0, buys: 0,
    businesses: {}, upgrades: {}, research: {}, resources: sanitizeResources(null), doctrine: null,
    streak: 0, lastDailyClaim: null,
    achievementClaims: {},
    daily: emptyDaily(timestamp),
    lastAt: timestamp, lastTapAt: 0,
    energy: ENERGY_CAPACITY, energyAt: timestamp
  };
}

export function sanitizeGameState(raw, timestamp = Date.now()) {
  const state = createInitialState(timestamp);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return state;

  state.coins = safeNumber(raw.coins);
  state.lifetime = safeNumber(raw.lifetime);
  state.taps = Math.floor(safeNumber(raw.taps));
  state.buys = Math.floor(safeNumber(raw.buys));

  for (const business of BUSINESS_CATALOG) {
    state.businesses[business.id] = Math.min(1_000_000, Math.floor(safeNumber(raw.businesses?.[business.id])));
    state.upgrades[business.id] = Math.min(5, Math.floor(safeNumber(raw.upgrades?.[business.id])));
  }
  for (const research of RESEARCH_CATALOG) {
    state.research[research.id] = Math.min(research.max, Math.floor(safeNumber(raw.research?.[research.id])));
  }
  state.resources = sanitizeResources(raw.resources);
  state.doctrine = BUSINESS_DOCTRINES.some(item => item.id === raw.doctrine) ? raw.doctrine : null;
  state.achievementClaims = {};
  for (const achievement of ACHIEVEMENTS) {
    state.achievementClaims[achievement.id] = raw.achievementClaims?.[achievement.id] === true;
  }

  state.streak = Math.min(365, Math.floor(safeNumber(raw.streak)));
  state.lastDailyClaim = isUtcDateKey(raw.lastDailyClaim) ? raw.lastDailyClaim : null;

  const daily = raw.daily && typeof raw.daily === "object" && !Array.isArray(raw.daily) ? raw.daily : {};
  state.daily = {
    date: isUtcDateKey(daily.date) ? daily.date : utcDate(timestamp),
    taps: Math.floor(safeNumber(daily.taps)),
    buys: Math.floor(safeNumber(daily.buys)),
    upgrades: Math.floor(safeNumber(daily.upgrades)),
    researches: Math.floor(safeNumber(daily.researches)),
    earned: safeNumber(daily.earned),
    claimed: daily.claimed === true,
    quests: {
      tap10: daily.quests?.tap10 === true,
      buy3: daily.quests?.buy3 === true,
      earn500: daily.quests?.earn500 === true,
      upgrade1: daily.quests?.upgrade1 === true,
      research1: daily.quests?.research1 === true
    }
  };

  state.lastAt = sanitizeSavedTimestamp(raw.lastAt, timestamp);
  state.lastTapAt = sanitizeSavedTimestamp(raw.lastTapAt, 0);
  state.energy = Math.min(energyCapacity(state), safeNumber(raw.energy ?? energyCapacity(state)));
  state.energyAt = sanitizeSavedTimestamp(raw.energyAt, timestamp);
  return state;
}


export const GAME_STATE_SCHEMA_VERSION = 3;

function migrateLegacyEnergyReserve(state, rawState) {
  const oldPowerLevel = Math.min(3, Math.floor(safeNumber(rawState?.research?.power)));
  const oldCapacity = 1000 + oldPowerLevel * 200;
  const oldEnergy = safeNumber(rawState?.energy ?? oldCapacity);
  state.energy = Math.min(ENERGY_CAPACITY, oldEnergy / oldCapacity * ENERGY_CAPACITY);
  return state;
}

export function decodePersistedGameState(raw, timestamp = Date.now()) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new GameError("INVALID_SAVE_FORMAT", "Сохранение игрока имеет неверный формат.", 500);
  }

  // Pre-versioned database rows stored the game state directly. Keep them readable
  // and mark them for a one-time, transactional migration on the next player write.
  if (!Object.hasOwn(raw, "schemaVersion")) {
    return { state: migrateLegacyEnergyReserve(sanitizeGameState(raw, timestamp), raw), needsMigration: true };
  }

  if (!Number.isSafeInteger(raw.schemaVersion) || raw.schemaVersion < 0 ||
      !raw.state || typeof raw.state !== "object" || Array.isArray(raw.state)) {
    throw new GameError("INVALID_SAVE_FORMAT", "Версия или содержимое сохранения повреждены.", 500);
  }
  if (raw.schemaVersion > GAME_STATE_SCHEMA_VERSION) {
    throw new GameError(
      "SAVE_VERSION_UNSUPPORTED",
      "Сохранение создано более новой версией игры. Обнови сервер перед продолжением.",
      409
    );
  }

  // Older envelopes are normalized through the current sanitizer. Missing energy
  // fields receive a full reserve once, without changing coins or business progress.
  const state = sanitizeGameState(raw.state, timestamp);
  if (raw.schemaVersion < 3) migrateLegacyEnergyReserve(state, raw.state);
  return { state, needsMigration: raw.schemaVersion !== GAME_STATE_SCHEMA_VERSION };
}

export function encodePersistedGameState(state) {
  return {
    schemaVersion: GAME_STATE_SCHEMA_VERSION,
    state: sanitizeGameState(state, Number.isFinite(state?.lastAt) ? state.lastAt : Date.now())
  };
}

export function levelFromLifetime(lifetime) {
  return calculatePlayerLevel(lifetime);
}
export function levelForState(state) { return levelFromLifetime(state.lifetime); }
export function ownedCount(state, id) { return Math.max(0, Math.floor(safeNumber(state.businesses[id]))); }
export function upgradeLevel(state, id) { return Math.min(5, Math.max(0, Math.floor(safeNumber(state.upgrades[id])))); }
export function researchLevel(state, id) {
  const item = RESEARCH_CATALOG.find(entry => entry.id === id);
  return Math.min(item?.max ?? 0, Math.max(0, Math.floor(safeNumber(state.research[id]))));
}
export function energyCapacity() { return ENERGY_CAPACITY; }
export function energyRegenerationPerSecond(state) {
  return ENERGY_REGEN_PER_SECOND + researchLevel(state, "power") * ENERGY_REGEN_PER_POWER_LEVEL;
}
function boundedGameCost(value) {
  // Prices must stay finite and representable by the server's safe-integer balance.
  // At extreme progression levels, saturate instead of leaking Infinity into JSON/UI.
  if (!Number.isFinite(value) || value >= MAX_SAFE) return MAX_SAFE;
  return Math.max(1, Math.ceil(value));
}

export function businessCost(state, item) {
  return boundedGameCost(item.base * Math.pow(1.16, ownedCount(state, item.id)));
}
export function businessUpgradeCost(state, item) {
  return boundedGameCost(item.base * (0.9 + ownedCount(state, item.id) * 0.45) * Math.pow(2.05, upgradeLevel(state, item.id)));
}
export function researchCost(state, item) {
  return boundedGameCost(item.base * Math.pow(2.4, researchLevel(state, item.id)));
}
export function offlineCapHours() {
  return OFFLINE_CAP_HOURS;
}
export function tapReward(state) {
  return 1 + Math.max(0, levelForState(state) - 1) + researchLevel(state, "marketing") * 2;
}
function businessRateWithContext(state, item, resourceCoverage, chainData, synergyMultiplier) {
  const network = RESOURCE_NETWORKS.find(entry => entry.targetId === item.id);
  const chain = chainData.multipliers[item.id] ?? 1;
  const chainEntry = chainData.items.find(entry => entry.targetId === item.id);
  const chainFactor = network
    ? resourceAdjustedChainMultiplier(chain, resourceCoverage[network.id], chainEntry?.coverage ?? 0)
    : chain;
  return item.rate
    * (1 + Math.max(0, levelForState(state) - 1) * 0.025)
    * (1 + upgradeLevel(state, item.id) * 0.45)
    * (1 + researchLevel(state, "automation") * 0.1)
    * synergyMultiplier
    * businessDoctrineMultiplier(state.doctrine, item.id)
    * chainFactor;
}

export function businessRate(state, item, resourceCoverage = calculateResourceCoverage(state.resources, state.businesses)) {
  const chainData = calculateProductionChains(state.businesses, state.research);
  const synergyMultiplier = calculateBusinessSynergies(state.businesses).multiplier;
  return businessRateWithContext(state, item, resourceCoverage, chainData, synergyMultiplier);
}

export function passiveIncomePerSecond(state, resourceCoverage = calculateResourceCoverage(state.resources, state.businesses)) {
  // All businesses share the same portfolio, research, synergies and resource coverage.
  // Compute those derived structures once instead of rebuilding them for every catalog item.
  const chainData = calculateProductionChains(state.businesses, state.research);
  const synergyMultiplier = calculateBusinessSynergies(state.businesses).multiplier;
  return BUSINESS_CATALOG.reduce(
    (total, item) => total + ownedCount(state, item.id) *
      businessRateWithContext(state, item, resourceCoverage, chainData, synergyMultiplier),
    0
  );
}

function addMoney(state, amount, countTowardDaily = true) {
  const value = Math.min(MAX_SAFE - state.coins, Math.max(0, Number(amount) || 0));
  if (!Number.isFinite(value) || value <= 0) return 0;
  state.coins += value;
  state.lifetime = Math.min(MAX_SAFE, state.lifetime + value);
  if (countTowardDaily) state.daily.earned = Math.min(MAX_SAFE, state.daily.earned + value);
  return value;
}

function refreshDaily(state, timestamp) {
  if (state.daily.date !== utcDate(timestamp)) state.daily = emptyDaily(timestamp);
}

function refreshEnergy(state, timestamp) {
  // Tapping pauses regeneration. The two-second grace period starts at the
  // most recent tap; only elapsed time after that point can restore energy.
  const regenerationStartsAt = Math.max(
    state.energyAt,
    state.lastTapAt > 0 ? state.lastTapAt + 2_000 : state.energyAt
  );
  const elapsedMs = Math.max(0, timestamp - regenerationStartsAt);
  if (elapsedMs > 0) {
    state.energy = Math.min(energyCapacity(state), state.energy + elapsedMs * energyRegenerationPerSecond(state) / 1000);
  }
  // Preserve monotonic time even if the device/server clock moves backwards.
  state.energyAt = Math.max(state.energyAt, timestamp);
}

export function accrueOffline(rawState, timestamp = Date.now()) {
  if (!Number.isSafeInteger(timestamp) || timestamp < 0 || timestamp > MAX_DATE_TIMESTAMP) {
    throw new GameError("INVALID_TIMESTAMP", "Некорректное время игрового действия.");
  }
  const state = sanitizeGameState(rawState, timestamp);
  refreshDaily(state, timestamp);
  refreshEnergy(state, timestamp);
  const elapsed = Math.max(0, Math.min(offlineCapHours(state) * 60 * 60 * 1000, timestamp - state.lastAt));
  const simulation = simulateResourceEconomy(state.resources, state.businesses, state.research, elapsed);
  state.resources = simulation.resources;
  const rate = passiveIncomePerSecond(state, simulation.coverage);
  const earned = addMoney(state, rate * elapsed / 1000, false);
  const todayElapsed = getTodayElapsedMs(timestamp, elapsed);
  state.daily.earned = Math.min(MAX_SAFE, state.daily.earned + Math.min(earned, rate * todayElapsed / 1000));
  state.lastAt = Math.max(state.lastAt, timestamp);
  return { state, earned, elapsedMs: elapsed, todayElapsedMs: todayElapsed };
}

function questValue(state, id) {
  if (id === "tap10") return state.daily.taps;
  if (id === "buy3") return state.daily.buys;
  if (id === "upgrade1") return state.daily.upgrades;
  if (id === "research1") return state.daily.researches;
  if (id === "earn500") return state.daily.earned;
  return -1;
}

const ACTION_FIELDS = Object.freeze({
  tap: [],
  buy: ["id"],
  upgrade: ["id"],
  research: ["id"],
  claim_daily: [],
  claim_quest: ["id"],
  claim_achievement: ["id"],
  choose_doctrine: ["id"],
  trade_resource: ["id","side","quantity"]
});

export function validateGameAction(action) {
  if (!action || typeof action !== "object" || Array.isArray(action) ||
      Object.getPrototypeOf(action) !== Object.prototype) {
    throw new GameError("INVALID_ACTION", "Некорректное действие.");
  }

  const type = action.type;
  if (typeof type !== "string" || !Object.hasOwn(ACTION_FIELDS, type)) {
    throw new GameError("UNKNOWN_ACTION", "Неизвестное игровое действие.");
  }

  const allowed = new Set(["type", ...ACTION_FIELDS[type]]);
  for (const key of Object.keys(action)) {
    if (!allowed.has(key)) {
      throw new GameError("INVALID_ACTION_FIELDS", "Действие содержит недопустимые поля.");
    }
  }

  if (ACTION_FIELDS[type].includes("id") &&
      (typeof action.id !== "string" || action.id.length < 1 || action.id.length > 64 || action.id.trim() !== action.id)) {
    throw new GameError("INVALID_ACTION", "Некорректный идентификатор действия.");
  }

  // Reject catalog misses before opening a database transaction or consuming a DB-backed rate limit.
  const catalogErrors = {
    buy: [BUSINESS_CATALOG, "UNKNOWN_BUSINESS", "Такого предприятия нет."],
    upgrade: [BUSINESS_CATALOG, "UNKNOWN_BUSINESS", "Такого предприятия нет."],
    research: [RESEARCH_CATALOG, "UNKNOWN_RESEARCH", "Такого исследования нет."],
    choose_doctrine: [BUSINESS_DOCTRINES, "UNKNOWN_DOCTRINE", "Такой корпоративной стратегии нет."],
    claim_quest: [DAILY_QUESTS, "UNKNOWN_QUEST", "Такого задания нет."],
    claim_achievement: [ACHIEVEMENTS, "UNKNOWN_ACHIEVEMENT", "Такого достижения нет."],
    trade_resource: [RESOURCE_NETWORKS, "UNKNOWN_RESOURCE", "Неизвестный ресурс."]
  };
  const catalogCheck = catalogErrors[type];
  if (catalogCheck && !catalogCheck[0].some(item => item.id === action.id)) {
    throw new GameError(catalogCheck[1], catalogCheck[2]);
  }

  if (type === "trade_resource") {
    if (action.side !== "buy" && action.side !== "sell") {
      throw new GameError("INVALID_TRADE_SIDE", "Некорректное направление сделки.");
    }
    if (!Number.isSafeInteger(action.quantity) || action.quantity < 1 || action.quantity > MAX_RESOURCE_TRADE) {
      throw new GameError("INVALID_TRADE_QUANTITY", "Некорректное количество.");
    }
  }
  return action;
}

export function requiresReferralCount(action) {
  if (!action || action.type !== "buy" || typeof action.id !== "string") return false;
  const business = BUSINESS_CATALOG.find(item => item.id === action.id);
  return Number.isSafeInteger(business?.referralRequired) && business.referralRequired > 0;
}

export function applyGameAction(rawState, action, timestamp = Date.now(), context = {}) {
  validateGameAction(action);
  const accrued = accrueOffline(rawState, timestamp);
  const suppliedReferralCount = Number(context?.referralCount);
  const referralCount = Number.isSafeInteger(suppliedReferralCount) && suppliedReferralCount >= 0
    ? suppliedReferralCount
    : 0;
  const state = accrued.state;
  const type = typeof action.type === "string" ? action.type : "";

  switch (type) {
    case "tap": {
      if (state.energy < TAP_ENERGY_COST) throw new GameError("ENERGY_DEPLETED", "Энергия восстанавливается. Попробуй немного позже.", 429);
      state.energy = Math.max(0, state.energy - TAP_ENERGY_COST);
      const reward = tapReward(state);
      addMoney(state, reward, true);
      state.taps += 1;
      state.daily.taps += 1;
      state.lastTapAt = timestamp;
      return { state, result: { type, reward, offlineEarned: accrued.earned } };
    }
    case "buy": {
      const item = BUSINESS_CATALOG.find(entry => entry.id === action.id);
      if (!item) throw new GameError("UNKNOWN_BUSINESS", "Такого предприятия нет.");
      if (levelForState(state) < item.unlock) throw new GameError("BUSINESS_LOCKED", "Предприятие пока недоступно.");
      if (item.referralRequired && referralCount < item.referralRequired) {
        throw new GameError("REFERRAL_REQUIRED", "Это предприятие откроется после приглашения нужного числа игроков.");
      }
      const price = businessCost(state, item);
      if (state.coins < price) throw new GameError("INSUFFICIENT_FUNDS", "Не хватает игрового капитала.");
      state.coins -= price;
      state.businesses[item.id] = ownedCount(state, item.id) + 1;
      state.buys += 1;
      state.daily.buys += 1;
      return { state, result: { type, id: item.id, price, offlineEarned: accrued.earned } };
    }
    case "upgrade": {
      const item = BUSINESS_CATALOG.find(entry => entry.id === action.id);
      if (!item) throw new GameError("UNKNOWN_BUSINESS", "Такого предприятия нет.");
      if (ownedCount(state, item.id) < 1) throw new GameError("BUSINESS_NOT_OWNED", "Сначала приобрети предприятие.");
      const tier = upgradeLevel(state, item.id);
      if (tier >= 5) throw new GameError("UPGRADE_MAXED", "Достигнут максимальный уровень.");
      const price = businessUpgradeCost(state, item);
      if (state.coins < price) throw new GameError("INSUFFICIENT_FUNDS", "Не хватает игрового капитала.");
      state.coins -= price;
      state.upgrades[item.id] = tier + 1;
      state.daily.upgrades += 1;
      return { state, result: { type, id: item.id, tier: tier + 1, price, offlineEarned: accrued.earned } };
    }
    case "choose_doctrine": {
      if (state.doctrine) throw new GameError("DOCTRINE_ALREADY_CHOSEN", "Корпоративная стратегия уже выбрана.");
      if (levelForState(state) < 5) throw new GameError("DOCTRINE_LOCKED", "Корпоративная стратегия откроется с 5 уровня.");
      const doctrine = BUSINESS_DOCTRINES.find(entry => entry.id === action.id);
      if (!doctrine) throw new GameError("UNKNOWN_DOCTRINE", "Такой корпоративной стратегии нет.");
      if (!canChooseBusinessDoctrine(doctrine.id, state.businesses, levelForState(state))) {
        throw new GameError("DOCTRINE_REQUIREMENT", "Для этой стратегии нужно владеть предприятием соответствующей отрасли.");
      }
      state.doctrine = doctrine.id;
      return { state, result: { type, id: doctrine.id, bonusPercent: doctrine.bonusPercent, offlineEarned: accrued.earned } };
    }
    case "research": {
      const item = RESEARCH_CATALOG.find(entry => entry.id === action.id);
      if (!item) throw new GameError("UNKNOWN_RESEARCH", "Такого исследования нет.");
      if (levelForState(state) < item.unlock) throw new GameError("RESEARCH_LOCKED", "Исследование пока недоступно.");
      const tier = researchLevel(state, item.id);
      if (tier >= item.max) throw new GameError("RESEARCH_MAXED", "Исследование полностью завершено.");
      const price = researchCost(state, item);
      if (state.coins < price) throw new GameError("INSUFFICIENT_FUNDS", "Не хватает игрового капитала.");
      state.coins -= price;
      state.research[item.id] = tier + 1;
      state.daily.researches += 1;
      return { state, result: { type, id: item.id, tier: tier + 1, price, offlineEarned: accrued.earned } };
    }
    case "trade_resource": {
      const trade = calculateResourceTrade({
        resources: state.resources, businesses: state.businesses, research: state.research,
        coins: state.coins, id: action.id, side: action.side, quantity: action.quantity, timestamp
      });
      if (!trade.ok) {
        const errors = {
          UNKNOWN_RESOURCE: ["UNKNOWN_RESOURCE","Неизвестный ресурс."],
          INVALID_SIDE: ["INVALID_TRADE_SIDE","Некорректное направление сделки."],
          INVALID_QUANTITY: ["INVALID_TRADE_QUANTITY","Некорректное количество."],
          WAREHOUSE_FULL: ["WAREHOUSE_FULL","На складе недостаточно места."],
          INSUFFICIENT_FUNDS: ["INSUFFICIENT_FUNDS","Не хватает игрового капитала."],
          INSUFFICIENT_STOCK: ["INSUFFICIENT_STOCK","Недостаточно ресурсов для продажи."],
          BALANCE_CAP: ["BALANCE_CAP","Баланс достиг максимума. Освободи место в балансе перед продажей."]
        };
        const [code,message] = errors[trade.reason] ?? ["TRADE_REJECTED","Сделка отклонена."];
        throw new GameError(code,message);
      }
      state.resources = trade.resources;
      if (trade.side === "buy") state.coins -= trade.total;
      else addMoney(state,trade.total);
      return { state, result:{ type, id:trade.id, side:trade.side, quantity:trade.quantity, unitPrice:trade.unitPrice, total:trade.total, offlineEarned:accrued.earned } };
    }
    case "claim_daily": {
      if (state.daily.claimed || state.lastDailyClaim === utcDate(timestamp)) {
        throw new GameError("DAILY_ALREADY_CLAIMED", "Ежедневный бонус уже получен.");
      }
      const streak = getDailyStreak(state.lastDailyClaim, state.streak, timestamp);
      const reward = getDailyReward(streak);
      state.streak = streak;
      state.lastDailyClaim = utcDate(timestamp);
      state.daily.claimed = true;
      addMoney(state, reward, false);
      return { state, result: { type, reward, streak, offlineEarned: accrued.earned } };
    }
    case "claim_quest": {
      const quest = DAILY_QUESTS.find(entry => entry.id === action.id);
      if (!quest) throw new GameError("UNKNOWN_QUEST", "Такого задания нет.");
      if (state.daily.quests[quest.id]) throw new GameError("QUEST_ALREADY_CLAIMED", "Награда за задание уже получена.");
      if (questValue(state, quest.id) < quest.target) throw new GameError("QUEST_NOT_COMPLETE", "Задание ещё не выполнено.");
      state.daily.quests[quest.id] = true;
      addMoney(state, quest.reward, false);
      return { state, result: { type, id: quest.id, reward: quest.reward, offlineEarned: accrued.earned } };
    }
    case "claim_achievement": {
      const achievement = ACHIEVEMENTS.find(entry => entry.id === action.id);
      if (!achievement) throw new GameError("UNKNOWN_ACHIEVEMENT", "Такого достижения нет.");
      if (state.achievementClaims[achievement.id]) {
        throw new GameError("ACHIEVEMENT_ALREADY_CLAIMED", "Награда за это достижение уже получена.");
      }
      const progress = getAchievementProgress(state, achievement.id);
      if (!progress?.unlocked) {
        throw new GameError("ACHIEVEMENT_NOT_UNLOCKED", "Сначала выполни условия достижения.");
      }
      state.achievementClaims[achievement.id] = true;
      addMoney(state, achievement.reward, false);
      return {
        state,
        result: { type, id: achievement.id, reward: achievement.reward, offlineEarned: accrued.earned }
      };
    }
    default:
      throw new GameError("UNKNOWN_ACTION", "Неизвестное игровое действие.");
  }
}
