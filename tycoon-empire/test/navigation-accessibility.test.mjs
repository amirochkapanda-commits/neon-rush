import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../modern-light.css", import.meta.url), "utf8");
const i18n = readFileSync(new URL("../i18n.mjs", import.meta.url), "utf8");
const moduleMatch = html.match(/<script type="module">([\s\S]*?)<\/script>/);
assert.ok(moduleMatch, "the frontend module must exist");
const source = moduleMatch[1].replace(/^\s*import\s+.*?;\s*$/gm, "");

test("the profile shortcut exposes the active destination to assistive technology", () => {
  assert.match(html, /<button class="profile-chip" id="profileShortcut"[^>]*aria-controls="profileScreen"/);
  const goStart = source.indexOf("function go(tab");
  const backStart = source.indexOf("function handleTelegramBackButton", goStart);
  assert.ok(goStart >= 0 && backStart > goStart, "tab navigation function must exist");
  const go = source.slice(goStart, backStart);
  assert.match(go, /const profileShortcut=\$\("profileShortcut"\)/);
  assert.match(go, /if\(tab==="profile"\)profileShortcut\.setAttribute\("aria-current","page"\)/);
  assert.match(go, /else profileShortcut\.removeAttribute\("aria-current"\)/);
  assert.match(go, /if\(active\)el\.setAttribute\("aria-current","page"\);else el\.removeAttribute\("aria-current"\)/);
});

test("the current profile destination has a visible Modern Light selected state", () => {
  assert.match(css, /#profileShortcut\[aria-current="page"\]\s*\{/);
  assert.match(css, /#profileShortcut\[aria-current="page"\][\s\S]*?background:\s*#e8f3e5/);
});


test("every screen is a named region with a focusable localized heading", () => {
  const screens = [
    ["homeScreen", "mineScreenTitle"],
    ["businessScreen", "portfolioRegisterTitle"],
    ["tasksScreen", "tasksScreenTitle"],
    ["friendsScreen", "friendsScreenTitle"],
    ["ratingScreen", "ratingScreenTitle"],
    ["profileScreen", "profileScreenTitle"]
  ];
  for (const [screenId, headingId] of screens) {
    const section = new RegExp(`<section id="${screenId}" class="tab-screen(?: active)?" aria-labelledby="${headingId}">`);
    const heading = new RegExp(`<h[1-6] id="${headingId}"[^>]*data-screen-heading tabindex="-1"`);
    assert.match(html, section, `${screenId} must expose a named region`);
    assert.match(html, heading, `${screenId} must have a programmatically focusable heading`);
  }
  assert.match(html, /<h3 id="mineScreenTitle" role="heading" aria-level="1"/);
});

test("screen navigation moves focus after restoring that screen's scroll position", () => {
  const goStart = source.indexOf("function go(tab");
  const backStart = source.indexOf("function handleTelegramBackButton", goStart);
  const go = source.slice(goStart, backStart);
  const scrollRestore = go.indexOf("window.scrollTo(0,tabScrollPositions[tab]||0)");
  const focusHeading = go.indexOf('target.querySelector("[data-screen-heading]")?.focus({preventScroll:true})');
  assert.ok(scrollRestore >= 0 && focusHeading > scrollRestore, "focus follows scroll restoration");
  assert.ok(go.includes("preventScroll:true"), "focus must not discard the restored scroll position");
});

test("energy, level and recommended-goal meters expose named accessible progress values", () => {
  assert.ok(html.includes('<span id="energyLabel" data-i18n="mine.energy">'));
  assert.ok(html.includes('class="energy-track" role="progressbar" aria-labelledby="energyLabel" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100"'));
  assert.ok(html.includes('class="level-progress-track" role="progressbar" aria-labelledby="levelProgressLabel" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"'));
  assert.ok(html.includes('class="goal-progress-track" role="progressbar" aria-labelledby="goalTitle" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"'));
  assert.ok(source.includes('bar.parentElement?.setAttribute("aria-valuenow",String(percent))'));
  assert.ok(source.includes('$("levelProgressBar").parentElement.setAttribute("aria-valuenow",progress.percent.toFixed(2))'));
  assert.equal(source.split('bar.parentElement.setAttribute("aria-valuenow",goalPercent.toFixed(1))').length - 1, 1);
  assert.ok(source.includes('bar.parentElement.setAttribute("aria-valuenow","100")'));
});


test("business controls expose contextual names and upgrade progress semantics", () => {
  const start = source.indexOf("function renderBusiness(containerId,limit)");
  const end = source.indexOf("function renderDistrictAtlas()", start);
  assert.ok(start >= 0 && end > start, "business renderer must exist");
  const render = source.slice(start, end);
  assert.ok(render.includes("business.actionAria"));
  assert.ok(render.includes("business.upgradeActionAria"));
  assert.match(render, /data-upgrade=.*?aria-label=/);
  assert.ok(render.includes("business.action.upgrade"));
  assert.match(render, /role="progressbar" aria-label=.*?aria-valuemin="0" aria-valuemax="5" aria-valuenow=/);
});

test("achievement artwork is hidden from assistive technology because its text label is adjacent", () => {
  const start = source.indexOf("function renderQuests()");
  const end = source.indexOf("function syncGoalAction()", start);
  assert.ok(start >= 0 && end > start, "quest and achievement renderer must exist");
  const render = source.slice(start, end);
  assert.match(render, /class="ach-icon" aria-hidden="true"/);
});

test("daily quest progress and claim controls identify the specific quest", () => {
  const start = source.indexOf("function renderQuests()");
  const end = source.indexOf("function syncGoalAction()", start);
  assert.ok(start >= 0 && end > start, "quest renderer must exist");
  const render = source.slice(start, end);
  assert.ok(render.includes("tasks.questProgressAria"));
  assert.ok(render.includes("tasks.claimQuestAria"));
  assert.ok(render.includes("tasks.claimAchievementAria"));
  assert.match(render, /class="quest-icon" aria-hidden="true"/);
});


test("removed business dashboards are absent while concise gameplay feedback remains accessible", () => {
  for (const id of ["resourceList", "resourceMarketList", "productionList", "doctrineList", "synergyList"]) {
    assert.doesNotMatch(html, new RegExp('id="'+id+'"'), `${id} must not be rendered in the simplified business tab`);
  }
  assert.match(html, /<div class="toast" id="toast" role="status" aria-live="polite" aria-atomic="true">/);
});


test("large leaderboard, points-history and referral collections do not announce every rendered row", () => {
  for (const id of ["weeklyLeaderboard", "allTimeLeaderboard", "listingPointsHistory", "referralRewards"]) {
    const element = html.match(new RegExp(`<div\\b(?=[^>]*\\bid="${id}")[^>]*>`, "i"));
    assert.ok(element, `${id} container must exist`);
    assert.doesNotMatch(element[0], /\baria-live=/, `${id} must be navigable content rather than a full-list live announcement`);
  }
  for (const id of ["weeklyLeaderStatus", "allTimeLeaderStatus", "listingPointsStatus"]) {
    const element = html.match(new RegExp(`<p\\b(?=[^>]*\\bid="${id}")[^>]*>`, "i"));
    assert.ok(element, `${id} concise status must exist`);
    assert.match(element[0], /\baria-live="polite"/, `${id} must announce concise loading and result status`);
  }
});


test("resource-market, doctrine and research actions have contextual localized accessible names", () => {
  const marketStart = source.indexOf("function renderResourceMarket()");
  const marketEnd = source.indexOf("function renderProductionChains()", marketStart);
  const market = source.slice(marketStart, marketEnd);
  assert.ok(market.includes("market.buyActionAria"));
  assert.ok(market.includes("market.sellActionAria"));
  assert.equal((market.match(/aria-label=/g) || []).length, 4, "all four market actions must name the resource and quantity");

  const doctrineStart = source.indexOf("function renderDoctrines()");
  const doctrineEnd = source.indexOf("function renderSynergies()", doctrineStart);
  assert.ok(source.slice(doctrineStart, doctrineEnd).includes("strategy.actionAria"));

  const researchStart = source.indexOf("function renderResearch()");
  const researchEnd = source.indexOf("function renderQuests()", researchStart);
  const research = source.slice(researchStart, researchEnd);
  assert.ok(research.includes("research.upgradeAria"));
  assert.ok(research.includes("const researchName="));

  for (const key of ["market.buyActionAria", "market.sellActionAria", "strategy.actionAria", "research.upgradeAria"]) {
    assert.equal((i18n.match(new RegExp('"' + key.replaceAll(".", "\\.") + '"', "g")) || []).length, 2, key + " must exist in Russian and English");
  }
});


test("gameplay toast announces each complete status message to assistive technology", () => {
  assert.match(html, /id="toast"[^>]*role="status"[^>]*aria-live="polite"[^>]*aria-atomic="true"/);
  assert.match(source, /function showToast\(message\)\{const el=\$\("toast"\);el\.textContent="";if\(toastAnnouncementFrame!==null\)cancelAnimationFrame\(toastAnnouncementFrame\)/);
});

test("server action failures use localized, player-safe messages instead of raw technical errors", () => {
  const start = source.indexOf("function serverActionErrorMessage(error)");
  const end = source.indexOf("function playTapFeedback", start);
  assert.ok(start >= 0 && end > start, "server action error mapper must exist");
  const mapper = source.slice(start, end);
  const actionErrorCodes = [
    "TAP_TOO_FAST", "RATE_LIMITED", "INSUFFICIENT_FUNDS", "BUSINESS_NOT_OWNED",
    "ENERGY_DEPLETED", "UPGRADE_MAXED", "RESEARCH_MAXED", "QUEST_NOT_COMPLETE",
    "QUEST_ALREADY_CLAIMED", "ACHIEVEMENT_ALREADY_CLAIMED", "ACHIEVEMENT_NOT_UNLOCKED",
    "DAILY_ALREADY_CLAIMED", "BUSINESS_LOCKED", "RESEARCH_LOCKED", "DOCTRINE_LOCKED",
    "DOCTRINE_REQUIREMENT", "DOCTRINE_ALREADY_CHOSEN", "REFERRAL_REQUIRED",
    "WAREHOUSE_FULL", "INSUFFICIENT_STOCK", "UNKNOWN_RESOURCE", "INVALID_TRADE_SIDE",
    "INVALID_TRADE_QUANTITY", "TRADE_REJECTED", "UNKNOWN_BUSINESS", "UNKNOWN_RESEARCH",
    "UNKNOWN_DOCTRINE", "UNKNOWN_QUEST", "UNKNOWN_ACHIEVEMENT", "UNKNOWN_ACTION",
    "INVALID_ACTION", "INVALID_ACTION_FIELDS"
  ];
  for (const code of actionErrorCodes) {
    assert.ok(mapper.includes(code), code + " must have an intentional player-safe error path");
  }
  for (const code of ["AUTH_REQUIRED", "SESSION_REQUIRED", "INVALID_SESSION", "REQUEST_TIMEOUT", "NETWORK_ERROR", "DATABASE_NOT_READY", "INTERNAL_ERROR", "RATE_LIMITED"]) {
    assert.ok(mapper.includes(code), code + " must have a safe infrastructure/recovery path");
  }
  const applyStart = source.indexOf("async function applyServerAction(action,onSuccess)");
  const apply = source.slice(applyStart, start);
  assert.match(apply, /\["REVISION_CONFLICT","NETWORK_ERROR","REQUEST_TIMEOUT","INVALID_SERVER_RESPONSE","INVALID_ACTION_RESPONSE"\]\.includes\(error\?\.code\)/,
    "ambiguous action outcomes must reconcile the authoritative server snapshot before reporting failure");
  assert.doesNotMatch(source.slice(source.indexOf("async function applyServerAction"), start), /error\?\.message/, "raw server messages must not leak into player-facing toasts");
  for (const key of ["save.requestTimeout", "save.tapTooFast", "save.rateLimited", "save.telegramSession", "save.actionFailed", "save.questNotComplete", "save.rewardAlreadyClaimed", "save.requirementNotMet", "market.warehouseFull", "market.insufficientStock", "market.failed", "strategy.already"]) {
    assert.equal((i18n.match(new RegExp('"' + key.replaceAll(".", "\\.") + '"', "g")) || []).length, 2, key + " must exist in Russian and English");
  }
});


test("repeated identical gameplay toasts retrigger the atomic live announcement", () => {
  const start = source.indexOf("function showToast(message)");
  const end = source.indexOf("\n      function gameActionBlocked", start);
  assert.ok(start >= 0 && end > start, "toast function must exist");
  const toastFunction = source.slice(start, end).trim();
  const element = {
    textContent: "Previous message",
    classList: { values: new Set(), add(value) { this.values.add(value); }, remove(value) { this.values.delete(value); } }
  };
  const frames = new Map();
  const calls = { scheduled: 0, cancelled: 0, cleared: 0, timers: 0 };
  const context = {
    toastTimer: null,
    toastAnnouncementFrame: null,
    $(id) { assert.equal(id, "toast"); return element; },
    requestAnimationFrame(callback) { const id = ++calls.scheduled; frames.set(id, callback); return id; },
    cancelAnimationFrame(id) { calls.cancelled++; frames.delete(id); },
    clearTimeout() { calls.cleared++; },
    setTimeout() { return ++calls.timers; }
  };
  vm.runInNewContext(`${toastFunction}; showToast("Purchase complete"); showToast("Purchase complete");`, context);
  assert.equal(element.textContent, "", "the previous live-region text must be cleared before re-announcement");
  assert.equal(calls.scheduled, 2, "each toast must schedule a fresh announcement");
  assert.equal(calls.cancelled, 1, "a rapid replacement must cancel the stale pending announcement");
  assert.equal(frames.size, 1, "only the latest message should remain queued");
  frames.values().next().value();
  assert.equal(element.textContent, "Purchase complete", "the repeated message must be inserted after the clear");
  assert.equal(context.toastAnnouncementFrame, null, "the pending frame handle must be released");
  assert.ok(element.classList.values.has("show"), "the visual toast must remain visible");
  assert.equal(calls.cleared, 2, "the visible toast timeout must reset on each message");
});


test("energy guidance explains the two-second pause in both supported locales", () => {
  assert.match(i18n, /"mine\.energyAuto": "Начинает восстанавливаться через 2 секунды после нажатия"/);
  assert.match(i18n, /"mine\.energyAuto": "Starts regenerating 2 seconds after your last tap"/);
});

test("primary navigation exposes five uniquely named tab controls linked to real screens", () => {
  const nav = html.match(/<nav class="nav"[^>]*>([\\s\\S]*?)<\\/nav>/);
  assert.ok(nav, "primary navigation must exist");
  const controls = [...nav[1].matchAll(/<button\\b([^>]*)>([\\s\\S]*?)<\\/button>/g)];
  assert.equal(controls.length, 5, "the primary navigation must contain exactly five game destinations");
  const expected = new Map([
    ["home", "homeScreen"],
    ["business", "businessScreen"],
    ["tasks", "tasksScreen"],
    ["friends", "friendsScreen"],
    ["rating", "ratingScreen"]
  ]);
  const seen = new Set();
  for (const [, attributes, label] of controls) {
    const tab = attributes.match(/\\bdata-tab="([^"]+)"/)?.[1];
    const target = attributes.match(/\\baria-controls="([^"]+)"/)?.[1];
    assert.ok(expected.has(tab), "every navigation control must map to a supported tab");
    assert.equal(target, expected.get(tab), tab + " must point to its actual screen");
    assert.ok(!seen.has(tab), tab + " must not appear twice");
    seen.add(tab);
    assert.match(label, /data-i18n="nav\\.[a-z]+"/, tab + " must have a localized visible name");
    assert.match(attributes, /\\btype="button"/, tab + " must not submit an enclosing form");
    assert.match(attributes, /\\bclass="nav-btn(?: active)?"/, tab + " must use the shared navigation control style");
  }
  assert.deepEqual([...seen].sort(), [...expected.keys()].sort());
  for (const screenId of expected.values()) {
    assert.match(html, new RegExp('<section id="' + screenId + '" class="tab-screen(?: active)?"'));
  }
});

test("tab navigation updates the selected destination and clears stale selection", () => {
  const goStart = source.indexOf("function go(tab");
  const backStart = source.indexOf("function handleTelegramBackButton", goStart);
  const go = source.slice(goStart, backStart);
  assert.ok(goStart >= 0 && backStart > goStart, "tab navigation function must exist");
  assert.match(go, /el\\.classList\\.toggle\\("active",active\\)/);
  assert.match(go, /if\\(active\\)el\\.setAttribute\\("aria-current","page"\\);else el\\.removeAttribute\\("aria-current"\\)/);
  assert.match(go, /profileShortcut\\.setAttribute\\("aria-current","page"\\)/);
  assert.match(go, /profileShortcut\\.removeAttribute\\("aria-current"\\)/);
});
