export const SUPPORTED_LOCALES = Object.freeze(["ru", "en"]);
export const DEFAULT_LOCALE = "ru";
export const LANGUAGE_STORAGE_KEY = "tycoon_empire_language";

const MESSAGES = Object.freeze({
  ru: Object.freeze({
    "nav.mine": "Главная",
    "nav.business": "Бизнес",
    "nav.tasks": "Задания",
    "nav.friends": "Друзья",
    "friends.title": "Друзья империи",
    "friends.subtitle": "Приглашай друзей, открывай особые предприятия и развивай империю вместе.",
    "nav.leaders": "Рейтинг",
    "nav.profile": "Профиль",
    "profile.title": "Мой путь",
    "profile.subtitle": "Как растёт твоя империя",
    "profile.settings": "Резервная копия и настройки",
    "profile.settingsHint": "Дополнительно",
    "profile.language": "Язык игры",
    "profile.languageHint": "Выбери язык интерфейса",
    "profile.save": "Сохранение игры",
    "profile.backup": "Сохранить игру",
    "profile.download": "↓ Скачать копию",
    "profile.restore": "↑ Восстановить"
  }),
  en: Object.freeze({
    "nav.mine": "Mine",
    "nav.business": "Business",
    "nav.tasks": "Tasks",
    "nav.friends": "Friends",
    "friends.title": "Empire friends",
    "friends.subtitle": "Invite friends, unlock special businesses and grow your empire together.",
    "nav.leaders": "Leaders",
    "nav.profile": "Profile",
    "profile.title": "My journey",
    "profile.subtitle": "Your empire in progress",
    "profile.settings": "Backup and settings",
    "profile.settingsHint": "More",
    "profile.language": "Game language",
    "profile.languageHint": "Choose the interface language",
    "profile.save": "Game save",
    "profile.backup": "Back up your game",
    "profile.download": "↓ Download backup",
    "profile.restore": "↑ Restore"
  })
});

function supportedLocale(value) {
  const normalized = String(value ?? "").trim().toLowerCase().replace(/_/g, "-");
  if (normalized === "en" || normalized.startsWith("en-")) return "en";
  if (normalized === "ru" || normalized.startsWith("ru-")) return "ru";
  return null;
}

export function normalizeLocale(value, fallback = DEFAULT_LOCALE) {
  return supportedLocale(value) || (SUPPORTED_LOCALES.includes(fallback) ? fallback : DEFAULT_LOCALE);
}

export function createLocaleController({
  telegramLanguage,
  browserLanguage,
  storage,
  storageKey = LANGUAGE_STORAGE_KEY,
  defaultLocale = DEFAULT_LOCALE
} = {}) {
  let locale = normalizeLocale(defaultLocale);
  let hasSavedChoice = false;
  try {
    const saved = storage?.getItem?.(storageKey);
    if (saved != null && saved !== "") {
      locale = normalizeLocale(saved);
      hasSavedChoice = true;
    }
  } catch {
    // Storage can be unavailable in private or restricted WebViews.
  }
  if (!hasSavedChoice) locale = supportedLocale(telegramLanguage) || supportedLocale(browserLanguage) || locale;

  const controller = {
    get locale() { return locale; },
    t(key) { return MESSAGES[locale][key] ?? MESSAGES[DEFAULT_LOCALE][key] ?? key; },
    setLanguage(nextLocale) {
      locale = normalizeLocale(nextLocale, locale);
      try { storage?.setItem?.(storageKey, locale); } catch { /* The current session can still switch languages. */ }
      return locale;
    },
    apply(root) {
      if (!root?.querySelectorAll) return locale;
      const html = root.documentElement || (root.nodeType === 9 ? root.documentElement : null);
      if (html) html.lang = locale;
      for (const node of root.querySelectorAll("[data-i18n]")) {
        const key = node.getAttribute("data-i18n");
        if (key) node.textContent = controller.t(key);
      }
      return locale;
    }
  };
  return controller;
}
