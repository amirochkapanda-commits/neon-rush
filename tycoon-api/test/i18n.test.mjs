import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLocaleController, normalizeLocale, LANGUAGE_STORAGE_KEY } from "../../tycoon-empire/i18n.mjs";

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    values
  };
}

test("normalizes supported Telegram and browser language tags", () => {
  assert.equal(normalizeLocale("en-US"), "en");
  assert.equal(normalizeLocale("ru_RU"), "ru");
  assert.equal(normalizeLocale("de-DE"), "ru");
});

test("prefers an explicit saved language over Telegram and browser settings", () => {
  const storage = memoryStorage({ [LANGUAGE_STORAGE_KEY]: "en" });
  const locale = createLocaleController({ telegramLanguage: "ru", browserLanguage: "ru-RU", storage });
  assert.equal(locale.locale, "en");
  assert.equal(locale.t("nav.mine"), "Mine");
});

test("detects Telegram language before browser language and falls back to Russian", () => {
  assert.equal(createLocaleController({ telegramLanguage: "en-GB", browserLanguage: "ru" }).locale, "en");
  assert.equal(createLocaleController({ telegramLanguage: "de-DE", browserLanguage: "en-US" }).locale, "en");
  assert.equal(createLocaleController({ browserLanguage: "fi-FI" }).locale, "ru");
});

test("persists language changes and translates marked DOM nodes", () => {
  const storage = memoryStorage();
  const locale = createLocaleController({ storage });
  const nodes = [
    { key: "nav.mine", textContent: "Главная", getAttribute(name) { return name === "data-i18n" ? this.key : null; } },
    { key: "profile.title", textContent: "Мой путь", getAttribute(name) { return name === "data-i18n" ? this.key : null; } }
  ];
  const root = {
    documentElement: { lang: "ru" },
    querySelectorAll(selector) { assert.equal(selector, "[data-i18n], [data-i18n-aria-label], [data-i18n-title]"); return nodes; }
  };
  locale.setLanguage("en");
  locale.apply(root);
  assert.equal(storage.getItem(LANGUAGE_STORAGE_KEY), "en");
  assert.equal(root.documentElement.lang, "en");
  assert.equal(nodes[0].textContent, "Mine");
  assert.equal(nodes[1].textContent, "My journey");
});

test("localizes dynamic daily quests, achievement copy, and interpolation in both languages", () => {
  const controller = createLocaleController({ defaultLocale: "ru" });
  assert.equal(controller.t("quest.tap10.title"), "Активный предприниматель");
  assert.equal(controller.t("achievement.first.title"), "Первые шаги");
  assert.equal(controller.t("tasks.streakDays", { count: 4 }), "🔥 Серия: 4 дней");
  controller.setLanguage("en");
  assert.equal(controller.t("quest.tap10.title"), "Active entrepreneur");
  assert.equal(controller.t("quest.earn500.description"), "Earn 500 coins today");
  assert.equal(controller.t("achievement.first.title"), "First steps");
  assert.equal(controller.t("tasks.streakDays", { count: 4 }), "🔥 Streak: 4 days");
  assert.equal(controller.t("tasks.dailyNextReward", { reward: 125 }), "Your next login reward: 125 ◈.");
});

test("keeps the session usable when browser storage throws", () => {
  const storage = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  const locale = createLocaleController({ browserLanguage: "en", storage });
  assert.equal(locale.setLanguage("ru"), "ru");
  assert.equal(locale.t("nav.mine"), "Главная");
});


test("friends navigation and referral screen have Russian and English labels", () => {
  const controller = createLocaleController({ defaultLocale: "ru" });
  assert.equal(controller.t("nav.friends"), "Друзья");
  assert.equal(controller.t("friends.title"), "Друзья империи");
  controller.setLanguage("en");
  assert.equal(controller.t("nav.friends"), "Friends");
  assert.equal(controller.t("friends.title"), "Empire friends");
});


test("includes English and Russian copy for the primary gameplay screens", () => {
  const controller = createLocaleController({ defaultLocale: "ru" });
  const requiredKeys = [
    "mine.factory", "mine.tapDescription", "mine.energy", "mine.capital",
    "business.title", "business.subtitle", "business.newOptions",
    "tasks.title", "tasks.subtitle", "tasks.dailyTitle",
    "leaders.title", "leaders.weekly", "leaders.allTime",
    "friends.networkTitle", "friends.invite",
    "profile.results", "profile.autosave"
  ];
  for (const key of requiredKeys) {
    const russian = controller.t(key);
    assert.ok(russian && russian !== key, `missing Russian translation: ${key}`);
    controller.setLanguage("en");
    const english = controller.t(key);
    assert.ok(english && english !== key && english !== russian, `missing English translation: ${key}`);
    controller.setLanguage("ru");
  }
});

test("updates translated accessibility labels when the language changes", () => {
  const attributes = new Map([["data-i18n-aria-label", "mine.tap"]]);
  const node = {
    textContent: "",
    getAttribute(name) { return attributes.get(name) ?? null; },
    setAttribute(name, value) { attributes.set(name, value); }
  };
  const root = { documentElement: { lang: "ru" }, querySelectorAll() { return [node]; } };
  const controller = createLocaleController();
  controller.apply(root);
  assert.equal(attributes.get("aria-label"), "Нажать и получить капитал");
  controller.setLanguage("en");
  controller.apply(root);
  assert.equal(attributes.get("aria-label"), "Tap to earn capital");
});


test("localizes every base and referral business name and description in Russian and English", () => {
  const controller = createLocaleController({ defaultLocale: "ru" });
  const businessIds = [
    "kiosk", "market", "workshop", "restaurant", "factory", "tech", "tower", "space",
    "partner_pavilion", "logistics_center", "commerce_tower", "global_hub", "empire_headquarters"
  ];
  for (const id of businessIds) {
    for (const field of ["name", "desc"]) {
      const key = `business.${id}.${field}`;
      const russian = controller.t(key);
      assert.ok(russian && russian !== key, `missing Russian translation: ${key}`);
      controller.setLanguage("en");
      const english = controller.t(key);
      assert.ok(english && english !== key && english !== russian, `missing English translation: ${key}`);
      controller.setLanguage("ru");
    }
  }
  controller.setLanguage("en");
  assert.equal(controller.t("business.status.referrals", { count: 3 }), "Invites required: 3");
  assert.equal(controller.t("business.status.level", { level: 5 }), "Unlocks at level 5");
  assert.equal(controller.t("business.payback"), "Income and payback");
});


test("localizes all research titles, descriptions, effects and progression labels in Russian and English", () => {
  const controller = createLocaleController({ defaultLocale: "ru" });
  for (const id of ["automation", "marketing", "logistics", "power"]) {
    for (const field of ["name", "desc", "effect"]) {
      const key = `research.${id}.${field}`;
      const russian = controller.t(key);
      assert.ok(russian && russian !== key, `missing Russian translation: ${key}`);
      controller.setLanguage("en");
      const english = controller.t(key);
      assert.ok(english && english !== key && english !== russian, `missing English translation: ${key}`);
      controller.setLanguage("ru");
    }
  }
  controller.setLanguage("en");
  assert.equal(controller.t("research.state.unlock", { level: 4 }), "Unlocks at level 4");
  assert.equal(controller.t("research.state.need", { amount: "250" }), "250 ◈ more needed");
  assert.equal(controller.t("research.step", { current: 2, max: 3 }), "STEP 2 OF 3");
});


test("localizes leaderboard states, leagues and Listing Points history in Russian and English", () => {
  const controller = createLocaleController({ defaultLocale: "ru" });
  const keys = [
    "leaders.error", "leaders.legacyStatus", "leaders.legacyNote", "leaders.empty",
    "leaders.allTimeSummary", "leaders.loading", "points.error", "points.empty",
    "points.action.tap", "points.action.claim_daily", "points.action.claim_quest",
    "points.action.buy", "points.action.upgrade", "points.action.research",
    "points.action.choose_doctrine", "points.action.trade_resource",
    "points.action.claim_achievement", "points.category.activity",
    "points.category.empire", "points.category.strategy", "points.category.events"
  ];
  for (const key of keys) {
    const ru = controller.t(key);
    assert.ok(ru && ru !== key, `missing Russian translation: ${key}`);
    controller.setLanguage("en");
    const en = controller.t(key);
    assert.ok(en && en !== key && en !== ru, `missing English translation: ${key}`);
    controller.setLanguage("ru");
  }
  assert.equal(controller.t("leaders.weekPrefix", { date: "21 Dec" }), "Неделя с 21 Dec");
  controller.setLanguage("en");
  assert.equal(controller.t("leaders.weekPrefix", { date: "21 Dec" }), "Week of 21 Dec");
  assert.equal(controller.t("points.historyCount", { count: 20 }), "Showing the latest 20 credits.");
});


test("localizes referral milestones, statuses and sharing feedback in Russian and English", () => {
  const controller = createLocaleController({ defaultLocale: "ru" });
  assert.equal(controller.t("friends.milestone", { count: 2, status: controller.t("friends.unlocked") }), "2 приглашённых · ОТКРЫТО");
  assert.equal(controller.t("friends.linkReady"), "Персональная ссылка готова. Приглашай новых игроков.");
  controller.setLanguage("en");
  assert.equal(controller.t("friends.milestone", { count: 2, status: controller.t("friends.unlocked") }), "2 invited · UNLOCKED");
  assert.equal(controller.t("friends.linkReady"), "Your personal link is ready. Invite new players.");
  assert.equal(controller.t("friends.shareText"), "Join me in TYCOON EMPIRE!");
});


test("localizes gameplay feedback and the recommended next-step flow in both languages", () => {
  const controller = createLocaleController({ defaultLocale: "ru" });
  assert.equal(controller.t("toast.buySuccess", { name: "Фабрика" }), "Фабрика: покупка успешна");
  assert.equal(controller.t("toast.dailyReward", { streak: 7, reward: 200 }), "День серии 7: +200 ◈");
  assert.equal(controller.t("goal.businessWait", { amount: "250" }), "Осталось 250 ◈ до покупки. Нажимай на фабрику или дождись пассивного дохода.");
  controller.setLanguage("en");
  assert.equal(controller.t("toast.buySuccess", { name: "Factory" }), "Factory: purchase successful");
  assert.equal(controller.t("toast.dailyReward", { streak: 7, reward: 200 }), "Streak day 7: +200 ◈");
  assert.equal(controller.t("goal.businessWait", { amount: "250" }), "250 ◈ left to buy. Tap the factory or wait for passive income.");
});


test("localizes save recovery, reset, strategy and market feedback in Russian and English", () => {
  const controller = createLocaleController({ defaultLocale: "ru" });
  const keys = [
    "save.corrupt", "save.unavailable", "save.failed", "save.backupDownloaded",
    "save.backupDownloadedNoAutosave", "save.backupCreateFailed", "save.waitForSync",
    "save.alreadyImported", "save.imported", "save.importBlocked", "save.invalidLegacy",
    "save.migrationFailed", "save.importUnavailable", "save.backupFailed",
    "save.restoredConflict", "save.restored", "save.invalidBackup", "save.checking",
    "save.revisionConflict", "save.connectionRestored", "save.serverUnavailable",
    "save.fileTooLarge", "save.fileReadFailed", "save.waitSync", "save.resetConflict",
    "save.resetServerUnavailable", "save.reset", "save.resetOldCopy", "save.resetFailed",
    "save.confirmReset", "strategy.already", "strategy.requirement", "strategy.selected",
    "market.buy", "market.sell", "market.failed"
  ];
  for (const key of keys) {
    const russian = controller.t(key);
    assert.ok(russian && russian !== key, `missing Russian translation: ${key}`);
    controller.setLanguage("en");
    const english = controller.t(key);
    assert.ok(english && english !== key && english !== russian, `missing English translation: ${key}`);
    controller.setLanguage("ru");
  }
  assert.equal(controller.t("strategy.selected", { name: "Factory" }), "Стратегия закреплена: Factory");
  controller.setLanguage("en");
  assert.equal(controller.t("market.buy", { quantity: 3, total: "120" }), "Bought 3 units · 120 ◈");
});


test("localizes save restore prompts and doctrine names, descriptions and actions", () => {
  const controller = createLocaleController({ defaultLocale: "ru" });
  assert.equal(controller.t("save.restorePromptConflict").includes("серверное сохранение не изменится"), true);
  assert.equal(controller.t("doctrine.industrial.name"), "Промышленный концерн");
  assert.equal(controller.t("strategy.effect", { percent: 17 }), "+17% к доходу этой отрасли");
  controller.setLanguage("en");
  assert.equal(controller.t("doctrine.industrial.name"), "Industrial group");
  assert.equal(controller.t("strategy.industryList", { names: "Factory", owned: 1, total: 2 }), "Industries: Factory. Owned: 1/2.");
});


test("localizes resource inventory, market, production chains and synergies in both languages", () => {
  const controller = createLocaleController({ defaultLocale: "ru" });
  const keys = [
    "market.resource.food", "market.resource.components", "market.resource.data", "market.resource.alloys",
    "market.inventory", "market.flow", "market.coverage", "market.stockPrice",
    "market.buy10", "market.buy50", "market.sell10", "market.sellAll",
    "market.warehouseFull", "market.insufficientFunds", "market.insufficientStock",
    "chain.total", "chain.bonus", "chain.waiting", "chain.supplied", "chain.supplierExists", "chain.needBoth",
    "chain.food.name", "chain.food.desc", "chain.manufacturing.name", "chain.manufacturing.desc",
    "chain.smart-city.name", "chain.smart-city.desc", "chain.aerospace.name", "chain.aerospace.desc",
    "synergy.total", "synergy.progress", "synergy.active", "synergy.inactive",
    "synergy.commerce.name", "synergy.commerce.desc", "synergy.production.name", "synergy.production.desc",
    "synergy.innovation.name", "synergy.innovation.desc"
  ];
  for (const key of keys) {
    const ru = controller.t(key);
    assert.ok(ru && ru !== key, `missing Russian translation: ${key}`);
    controller.setLanguage("en");
    const en = controller.t(key);
    assert.ok(en && en !== key && en !== ru, `missing English translation: ${key}`);
    controller.setLanguage("ru");
  }
  assert.equal(controller.t("chain.supplied", { supplied: 2, target: 3, capacity: 4 }), "Обеспечено 2 из 3 · мощность 4");
  controller.setLanguage("en");
  assert.equal(controller.t("market.stockPrice", { stock: 12, capacity: 500, buyPrice: 4, sellPrice: 2 }), "Stock 12 / 500 · buy 4 ◈ · sell 2 ◈ per unit");
});


test("localizes remaining player-facing status, profile, city atlas and accessibility copy in both languages", () => {
  const controller = createLocaleController({ defaultLocale: "ru" });
  const keys = [
    "common.defaultPlayerName", "save.status.enabled", "save.status.retry",
    "save.status.ariaEnabled", "save.status.ariaRetry", "save.importConfirm",
    "business.max", "business.upgradeAria", "business.warehouseCapacity",
    "mine.citySummary", "mine.cityState.built", "mine.cityState.locked",
    "mine.cityState.available", "mine.cityCount.owned", "mine.cityCount.level",
    "mine.cityCount.free", "mine.districtAria", "mine.incomeUnit",
    "mine.levelPrefix", "mine.levelProgress", "mine.tapHint",
    "profile.levelLine", "profile.rank.beginner", "profile.rank.entrepreneur",
    "profile.rank.magnate", "profile.rank.legend", "profile.saveModeAuto",
    "profile.saveTitle", "profile.saveCopy", "profile.saveBadge",
    "profile.saveFootnote", "profile.backupCopy", "save.importTitleDisabled",
    "save.importTitleWait", "save.importTitleRestore", "save.resetTitleConflict",
    "save.resetTitle", "goal.aria.buyBusiness", "goal.aria.buyUpgrade",
    "goal.aria.openBusiness", "research.levelAria", "strategy.confirm",
    "leaders.connectingProfile"
  ];
  for (const key of keys) {
    const ru = controller.t(key);
    assert.ok(ru && ru !== key, `missing Russian translation: ${key}`);
    controller.setLanguage("en");
    const en = controller.t(key);
    assert.ok(en && en !== key && en !== ru, `missing English translation: ${key}`);
    controller.setLanguage("ru");
  }
  assert.equal(controller.t("mine.districtAria", { index: "02", name: "Фабрика", state: "застроен, 2 шт." }), "Район 02, Фабрика: застроен, 2 шт.");
  controller.setLanguage("en");
  assert.equal(controller.t("mine.districtAria", { index: "02", name: "Factory", state: "built, 2 owned" }), "District 02, Factory: built, 2 owned");
  assert.equal(controller.t("mine.cityCount.owned", { count: 2 }), "2 owned");
  assert.equal(controller.t("business.warehouseCapacity", { stock: "12", capacity: "500" }), "12 / 500 units");
});


test("localizes remaining static fallback labels and accessibility names in both languages", () => {
  const controller = createLocaleController({ defaultLocale: "ru" });
  const keys = [
    "mine.goalAria", "mine.atlasAria", "mine.atlasSummary",
    "business.citySeal", "business.progressAria", 
      "leaders.allTimeRank",
    "friends.loading", "profile.defaultLevel", "profile.statsAria",
    "profile.saveModeLabel", "profile.saveStatusLabel", "profile.clientVersion",
    "profile.progressLabel", "profile.migrationButton", "profile.migrationNote",
    "profile.resetLabel", "profile.resetButton", "nav.aria"
  ];
  for (const key of keys) {
    const ru = controller.t(key);
    assert.ok(ru && ru !== key, `missing Russian translation: ${key}`);
    controller.setLanguage("en");
    const en = controller.t(key);
    assert.ok(en && en !== key && en !== ru, `missing English translation: ${key}`);
    controller.setLanguage("ru");
  }
  assert.equal(controller.t("mine.atlasSummary", { businesses: 3, districts: 2 }), "3 предприятий · 2 районов освоено");
  controller.setLanguage("en");
  assert.equal(controller.t("mine.atlasSummary", { businesses: 3, districts: 2 }), "3 businesses · 2 districts developed");
});


test("primary static fallback labels are wired to locale keys in the shipped HTML", () => {
  const html = readFileSync(new URL("../../tycoon-empire/index.html", import.meta.url), "utf8");
  const requiredMarkup = [
    'data-i18n-aria-label="mine.goalAria"',
    'data-i18n="mine.atlasSummary"',
    'data-i18n-aria-label="mine.atlasAria"',
    'data-i18n="business.citySeal"',
    'data-i18n-aria-label="business.progressAria"',
    'data-i18n="leaders.allTimeRank"',
    'data-i18n="friends.loading"',
    'data-i18n="profile.defaultLevel"',
    'data-i18n-aria-label="profile.statsAria"',
    'data-i18n="profile.saveModeLabel"',
    'data-i18n="profile.saveStatusLabel"',
    'data-i18n="profile.clientVersion"',
    'data-i18n="profile.progressLabel"',
    'data-i18n="profile.migrationButton"',
    'data-i18n="profile.migrationNote"',
    'data-i18n="profile.resetLabel"',
    'data-i18n="profile.resetButton"',
    'data-i18n-aria-label="nav.aria"',
    'data-i18n="common.defaultPlayerName"',
    'data-i18n="profile.saveTitle"',
    'data-i18n="profile.saveCopy"',
    'data-i18n="profile.saveBadge"',
    'data-i18n="profile.saveFootnote"'
  ];
  for (const marker of requiredMarkup) assert.ok(html.includes(marker), `missing localized markup: ${marker}`);
});

 
test("localizes the five-hour offline cap and language selector accessible name", () => {
  const controller = createLocaleController({ defaultLocale: "ru" });
  assert.equal(controller.t("mine.offlineCap"), "5 часов");
  controller.setLanguage("en");
  assert.equal(controller.t("mine.offlineCap"), "5 hours");
  assert.equal(controller.t("profile.language"), "Game language");
  const html = readFileSync(new URL("../../tycoon-empire/index.html", import.meta.url), "utf8");
  assert.match(html, /data-i18n="mine\.offlineCap"/);
  assert.match(html, /data-i18n-aria-label="profile\.language"/);
});

test("every locale key referenced by shipped HTML exists in both RU and EN dictionaries", () => {
  const dictionary = readFileSync(new URL("../../tycoon-empire/i18n.mjs", import.meta.url), "utf8");
  const html = readFileSync(new URL("../../tycoon-empire/index.html", import.meta.url), "utf8");
  const ruStart = dictionary.indexOf("ru: Object.freeze({");
  const enStart = dictionary.indexOf("en: Object.freeze({");
  assert.ok(ruStart >= 0 && enStart > ruStart, "locale dictionary blocks must exist");
  const enEnd = dictionary.indexOf("\n  })\n});", enStart);
  assert.ok(enEnd > enStart, "English locale dictionary must close");
  const extractKeys = (block) => new Set([...block.matchAll(/^\s*"([^"]+)"\s*:/gm)].map((match) => match[1]));
  const ruKeys = extractKeys(dictionary.slice(ruStart, enStart));
  const enKeys = extractKeys(dictionary.slice(enStart, enEnd));
  const usedKeys = new Set([...html.matchAll(/data-i18n(?:-aria-label|-title)?="([^"]+)"/g)].map((match) => match[1]));
  assert.ok(usedKeys.size > 0, "shipped HTML should reference localized strings");
  for (const key of usedKeys) {
    assert.ok(ruKeys.has(key), `missing Russian dictionary entry: ${key}`);
    assert.ok(enKeys.has(key), `missing English dictionary entry: ${key}`);
  }
});


test("business portfolio headings avoid a stale fixed business count", () => {
  const locale = createLocaleController({ defaultLocale: "ru" });
  assert.equal(locale.t("business.slots"), "ПОРТФЕЛЬ ПРЕДПРИЯТИЙ");
  assert.equal(locale.t("business.count"), "ВСЕ НАПРАВЛЕНИЯ");
  locale.setLanguage("en");
  assert.equal(locale.t("business.slots"), "BUSINESS PORTFOLIO");
  assert.equal(locale.t("business.count"), "ALL BUSINESS TYPES");
});


test("business income labels distinguish portfolio totals from per-business rates in both locales", () => {
  const locale = createLocaleController({ defaultLocale: "ru" });
  assert.equal(locale.t("business.portfolioPerSecond"), "всего / сек");
  assert.equal(locale.t("business.perBusinessPerSecond"), "за бизнес / сек");
  locale.setLanguage("en");
  assert.equal(locale.t("business.portfolioPerSecond"), "portfolio / sec");
  assert.equal(locale.t("business.perBusinessPerSecond"), "per business / sec");
});

test("localizes every business synergy in Russian and English", () => {
  const controller = createLocaleController({ defaultLocale: "ru" });
  for (const id of ["commerce", "production", "innovation", "referral-network"]) {
    for (const suffix of ["name", "desc"]) {
      const key = `synergy.${id}.${suffix}`;
      const russian = controller.t(key);
      assert.ok(russian && russian !== key, `missing Russian synergy translation: ${key}`);
      controller.setLanguage("en");
      const english = controller.t(key);
      assert.ok(english && english !== key && english !== russian, `missing English synergy translation: ${key}`);
      controller.setLanguage("ru");
    }
  }
});
