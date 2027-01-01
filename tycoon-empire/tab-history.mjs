const DEFAULT_TABS = Object.freeze(["home", "business", "tasks", "friends", "rating", "profile"]);

export function createTabHistory({
  initialTab = "home",
  homeTab = "home",
  tabs = DEFAULT_TABS,
  maxEntries = 24
} = {}) {
  const allowedTabs = new Set(
    (Array.isArray(tabs) ? tabs : DEFAULT_TABS)
      .filter((tab) => typeof tab === "string" && tab.trim())
      .map((tab) => tab.trim())
  );
  if (allowedTabs.size === 0) allowedTabs.add("home");

  const safeHomeTab = allowedTabs.has(homeTab) ? homeTab : allowedTabs.values().next().value;
  let currentTab = allowedTabs.has(initialTab) ? initialTab : safeHomeTab;
  const stack = [];
  const requestedLimit = Number.isFinite(Number(maxEntries)) ? Math.trunc(Number(maxEntries)) : 24;
  const historyLimit = Math.max(1, Math.min(50, requestedLimit));

  return Object.freeze({
    get current() {
      return currentTab;
    },
    get canGoBack() {
      return stack.length > 0 || currentTab !== safeHomeTab;
    },
    get length() {
      return stack.length;
    },
    navigate(nextTab) {
      const next = typeof nextTab === "string" ? nextTab.trim() : "";
      if (!allowedTabs.has(next) || next === currentTab) return currentTab;

      stack.push(currentTab);
      if (stack.length > historyLimit) stack.splice(0, stack.length - historyLimit);
      currentTab = next;
      return currentTab;
    },
    back() {
      while (stack.length > 0) {
        const previous = stack.pop();
        if (allowedTabs.has(previous) && previous !== currentTab) {
          currentTab = previous;
          return currentTab;
        }
      }
      currentTab = safeHomeTab;
      return currentTab;
    },
    reset(nextTab = safeHomeTab) {
      const next = typeof nextTab === "string" && allowedTabs.has(nextTab) ? nextTab : safeHomeTab;
      stack.length = 0;
      currentTab = next;
      return currentTab;
    }
  });
}
