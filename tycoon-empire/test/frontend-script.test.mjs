import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { createSnapshotRefreshCoordinator } from "../snapshot-refresh.mjs";
import { readFileSync as readReferralFetchSource } from "node:fs";

const referralFetchSource = readReferralFetchSource(new URL("../referral-fetch.mjs", import.meta.url), "utf8");

// Combine linked stylesheets for legacy static assertions while keeping the HTML source separate.
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8")
  + "\n" + readFileSync(new URL("../game-base.css", import.meta.url), "utf8")
  + "\n" + readFileSync(new URL("../modern-light.css", import.meta.url), "utf8");
const catalogSource = readFileSync(new URL("../game-catalog.mjs", import.meta.url), "utf8");
const match = html.match(/<script type="module">([\s\S]*?)<\/script>/);
assert.ok(match, "the main module script must exist");
const source = match[1].replace(/^\s*import\s+.*?;\s*$/gm, "");

test("daily quest UI derives identifiers, targets and rewards from the shared rules module", () => {
  assert.match(match[1], /DAILY_QUESTS, getDailyReward/);
  assert.match(source, /function questItems\(\)\{return DAILY_QUESTS\.map/);
  assert.doesNotMatch(source, /id:"earn500"[^}]*target:250/);
});

test("locale and game persistence share the guarded storage adapter in restricted WebViews", () => {
  assert.ok(html.includes("./safe-storage.mjs?v=0.1.0"));
  assert.match(source, /const localStorage=createSafeStorage\(\(\)=>window\.localStorage\)/);
  assert.match(source, /const audioStorage=localStorage/);
  assert.match(source, /createLocaleController\(\{telegramLanguage:tg\?\.initDataUnsafe\?\.user\?\.language_code,browserLanguage:window\.navigator\?\.language,storage:audioStorage\}\)/);
  assert.doesNotMatch(source, /createLocaleController\(\{[^}]*storage:window\.localStorage/);
  assert.doesNotMatch(source, /let audioStorage=null;try/);
});


test("profile sound and backup controls use valid class selectors", () => {
  const baseCss = readFileSync(new URL("../game-base.css", import.meta.url), "utf8");
  assert.ok(baseCss.includes(".sound-setting .sound-toggle{"));
  assert.ok(baseCss.includes(".backup-panel{margin-top:12px}"));
  assert.ok(!baseCss.includes("..sound-setting"));
  assert.ok(!baseCss.includes("}backup-panel{"));
});

test("referral network requests use the independent timeout helper", () => {
  assert.ok(match[1].includes("referral-fetch.mjs?v=0.1.0"));
  assert.match(source, /fetchReferralJson\(API_BASE\+"\/api\/v1\/referral-config"/);
  assert.match(source, /fetchReferralJson\(API_BASE\+"\/api\/v1\/referral-token"/);
  assert.match(source, /fetchReferralJson\(API_BASE\+"\/api\/v1\/referrals"/);
});

test("Telegram referral links use signed bot start payloads when no Mini App short name is configured", () => {
  assert.ok(match[1].includes("telegram-links.mjs?v=0.1.3"));
  assert.ok(source.includes("buildTelegramReferralLink({"));
  assert.ok(source.includes("readTelegramStartParam({"));
  assert.ok(source.includes("telegramStartParam"));
});

test("frontend business, upgrade and research prices use the same safe numeric cap as the server", () => {
  assert.match(source, /function cost\(item\)\{return businessCost\(state,item\);\}/);
  assert.match(source, /function upgradeCost\(item\)\{return businessUpgradeCost\(state,item\);\}/);
  assert.equal((source.match(/researchCost\(state,item\)/g) || []).length, 2);
  assert.doesNotMatch(source, /researchCost\(item\)/);
  assert.ok(html.includes("./game-catalog.mjs?v=0.1.2"));
  assert.match(html, /\.\/business-economy\.mjs\?v=0\.2\.0/);
  assert.match(source, /const catalog = BUSINESS_CATALOG/);
  assert.match(source, /const researchCatalog = RESEARCH_CATALOG/);
  assert.match(source, /function cost\(item\)\{return businessCost\(state,item\);\}/);
  assert.match(source, /function upgradeCost\(item\)\{return businessUpgradeCost\(state,item\);\}/);
  assert.doesNotMatch(source, /function boundedGameCost/);
  assert.doesNotMatch(source, /function researchCost\(/);
});


test("server-mode business actions defer stale balance and level checks to the authoritative server", () => {
  assert.match(source, /if\(!serverGameMode&&level\(\)<item\.unlock\)/);
  assert.match(source, /if\(!serverGameMode&&state\.coins<price\)\{showToast\(localeController\.t\("toast\.needCapital"\)\)/);
  assert.match(source, /if\(!serverGameMode&&state\.coins<price\)\{showToast\(localeController\.t\("toast\.needUpgradeCapital"\)\)/);
  assert.match(source, /if\(!serverGameMode&&state\.coins<price\)\{showToast\(localeController\.t\("toast\.needResearchCapital"\)\)/);
  const start = source.indexOf("function renderBusiness(containerId,limit)");
  const end = source.indexOf("function renderDistrictAtlas()", start);
  const render = source.slice(start, end);
  assert.match(render, /levelLocked=!serverGameMode&&level\(\)<item\.unlock/);
  assert.match(render, /afford=serverGameMode\|\|state\.coins>=price/);
  assert.match(render, /!serverGameMode&&state\.coins<uPrice\?'disabled':''/);
});

test("investment payback labels follow the selected interface locale", () => {
  assert.match(source, /formatPayback\(purchase\.seconds,localeController\.locale\)/);
  assert.match(source, /formatPayback\(upgrade\?\.seconds,localeController\.locale\)/);
});


test("dynamic energy, level and investment progress bars expose their current values to assistive technology", () => {
  assert.match(html, /class="energy-track"[^>]*aria-valuetext="500 \/ 500"/);
  assert.match(html, /class="level-progress-track"[^>]*aria-valuetext="0 \/ 0 ◈"/);
  assert.match(html, /class="goal-progress-track"[^>]*aria-valuetext="0 \/ 25 ◈"/);
  assert.match(source, /bar\.parentElement\?\.setAttribute\("aria-valuetext",label\?\.textContent\|\|""\)/);
  assert.match(source, /setAttribute\("aria-valuetext",text\.textContent\)/);
  assert.match(source, /setAttribute\("aria-valuetext",\$\("levelProgressText"\)\.textContent\)/);
});

test("the complete inline frontend module parses as JavaScript", () => {
  assert.doesNotThrow(() => new vm.Script(source, { filename: "tycoon-empire/index.html#module" }));
});

test("save conflicts are handled quietly without exposing technical status to players", () => {
  assert.match(source, /serverSaveConflict=false/);
  assert.ok(source.includes("serverSaveConflict=true;"));
  assert.equal(source.includes('showToast("Сохранения различаются'), false);
  assert.equal(source.includes("Конфликт сохранений · только локально"), false);
  assert.match(html, /<details class="advanced-group profile-save-details">/);
});

test("reset is blocked while local and server saves conflict, preserving the only local copy", () => {
  assert.match(source, /\$\("resetButton"\)\.disabled=serverGameMode\|\|serverBootstrapPending\|\|serverSaveConflict/);
  assert.match(source, /if\(serverSaveConflict\)\{showToast\(localeController\.t\("save\.resetConflict"\)\);return;\}/);
});

test("backup restore during a server conflict explicitly warns that PostgreSQL will remain unchanged", () => {
  assert.match(source, /const restorePrompt=localeController\.t\(serverSaveConflict\?"save\.restorePromptConflict":"save\.restorePromptNormal"\)/);
  assert.match(source, /showToast\(localeController\.t\(serverSaveConflict\?"save\.restoredConflict":"save\.restored"\)\)/);
  assert.match(source, /gameVersion:"0\.10\.0"/);
  assert.doesNotMatch(source, /gameVersion:"0\.7\.7"/);
});

test("save recovery details stay out of the normal player interface", () => {
  assert.match(html, /id="saveLocationTitle"/);
  assert.ok(source.includes('localeController.t("profile.saveTitle")'));
  assert.ok(source.includes('localeController.t("profile.saveCopy")'));
  assert.ok(source.includes('localeController.t("profile.saveFootnote")'));
  assert.ok(source.includes('localeController.t("profile.saveModeAuto")'));
  assert.match(source, /function setSaveStatus\(saved,persistent=localStorage\.persistent\).*save\.status\.ariaEnabled/);
  assert.match(html, /profile-save-details \.archive-ledger,.profile-save-details \.archive-local-tag\{display:none!important\}/);
});

test("frontend daily state uses shared UTC rules and counts offline income", () => {
  assert.match(match[1], /daily-rules\.mjs\?v=0\.7\.8/);
  assert.match(match[1], /passive-accrual\.mjs\?v=0\.7\.7/);
  assert.match(match[1], /business-synergies\.mjs\?v=0\.5\.0/);
  assert.match(source, /calculateBusinessSynergies\(state\.businesses\)/);
  assert.match(source, /function renderSynergies\(\)/);
  assert.match(source, /const today = \(\) => utcDate\(Date\.now\(\)\)/);
  assert.match(source, /addMoney\(accrual\.earned,false\)/);
  assert.match(source, /accrual\.dailyEarned/);
  assert.match(source, /calculatePassiveAccrual/);
  assert.doesNotMatch(source, /isTapAllowed\(state\.lastTapAt,now\)/);
  assert.match(source, /function energyCapacity\(\)\{return 500;\}/);
  assert.match(source, /function energyRegenPerSecond\(\)\{return 0\.5\+researchLevel\("power"\)\*0\.1;\}/);
  assert.match(source, /s\.lastAt=sanitizeSavedTimestamp\(raw\.lastAt,now\)/);
  assert.match(source, /s\.lastTapAt=sanitizeSavedTimestamp\(raw\.lastTapAt,0\)/);
  assert.match(source, /state\.lastAt=Math\.max\(state\.lastAt,now\)/);
  assert.match(source, /function save\(\)\{try\{saveStoredState\(localStorage,storageKey,state\);/);
  assert.match(source, /getDailyStreak\(state\.lastDailyClaim,state\.streak,Date\.now\(\)\)/);
});

test("frontend tracks the daily upgrade quest and resets it with daily state", () => {
  assert.match(source, /upgrades:Math\.floor\(safeNumber\(d\.upgrades\)\)/);
  assert.match(source, /state\.daily\.upgrades=\(state\.daily\.upgrades\|\|0\)\+1/);
  assert.match(source, /upgrade1:\{icon:"🛠️",titleKey:"quest\.upgrade1\.title",descKey:"quest\.upgrade1\.description",progressKey:"upgrades"\}/);
  assert.match(source, /researches:Math\.floor\(safeNumber\(d\.researches\)\)/);
  assert.match(source, /state\.daily\.researches=\(state\.daily\.researches\|\|0\)\+1/);
  assert.doesNotMatch(source, /id:"research1"/);
  assert.match(html, /id="questProgress">0 \/ 5/);
});


test("business cards show purchase and upgrade payback estimates", () => {
  assert.match(source, /function totalIncomeFor\(businesses,upgrades=state\.upgrades\)/);
  assert.match(source, /coverage=calculateResourceCoverage\(state\.resources,businesses\)/);
  assert.match(source, /chainData:calculateProductionChains\(businesses,state\.research\)/);
  assert.match(source, /coverage\[network\.id\]\?\?0/);
  assert.match(source, /calculateInvestmentPayback\(cost\(item\),before,totalIncomeFor\(nextBusinesses\)\)/);
  assert.match(source, /localeController\.t\('business\.payback'\)/);
  assert.match(source, /localeController\.t\('business\.purchase'\)/);
  assert.match(source, /localeController\.t\('business\.upgradeCost'\)/);
  assert.match(source, /localeController\.t\('business\.'\+item\.id\+'\.name'\)/);
  assert.match(match[1], /investment-analysis\.mjs\?v=0\.5\.5/);
  assert.match(html, /0\.5\.5/);
});


test("resource economy is integrated into saves, accrual, income and business UI", () => {
  assert.match(match[1], /resource-economy\.mjs\?v=0\.7\.7/);
  assert.match(source, /s\.resources=sanitizeResources\(raw\.resources\)/);
  assert.equal((source.match(/simulateResourceEconomy\(state\.resources,state\.businesses,state\.research,accrual\.elapsedMs\)/g)||[]).length, 2);
  assert.match(source, /function renderResourceInventory\(\)/);
  assert.match(html, /0\.6\.1/);
});

test("resource market UI uses shared quotes and validated trade actions",()=>{
  assert.match(match[1],/resource-market\.mjs\?v=0\.6\.1/);
  assert.match(source,/function tradeResource\(id,side,quantity\)/);
  assert.match(source,/calculateResourceTrade\(/);
  assert.match(source,/function renderResourceMarket\(\)/);
  assert.match(source,/data-market-buy/);
  assert.match(source,/data-market-sell/);
  assert.match(source,/let lastFullRenderAt=Date\.now\(\)/);
  assert.match(source,/if\(now-lastFullRenderAt>=5000\)\{lastFullRenderAt=now;render\(\);\}/);
  assert.match(source,/else\s*\{\s*lastFullRenderAt=Date\.now\(\);\s*render\(\);\s*refreshAuthoritativeSnapshot\(\{force:true\}\);\s*\}/);
});

test("offline income is strictly capped at five hours and logistics only improves supply capacity", () => {
  assert.ok(source.includes("function offlineCapHours(){return OFFLINE_CAP_HOURS;}"));
  assert.match(match[1], /offline-rules\.mjs\?v=0\.7\.6/);
  assert.match(catalogSource, /effect: "\+1 поставка на поставщика за уровень"/);
  assert.doesNotMatch(source, /офлайн-дохода за уровень/);
  assert.ok(html.includes('<span data-i18n="mine.offline">Пока тебя нет — до</span> <strong data-i18n="mine.offlineCap">5 часов</strong>'));
});

test("removed advanced business panels stay out of the player interface", () => {
  const start = html.indexOf('id="businessScreen"');
  const end = html.indexOf('id="tasksScreen"', start);
  const business = html.slice(start, end);
  assert.match(business, /id="allBusinesses"/);
  assert.doesNotMatch(business, /advanced-group|researchList|resourceList|resourceMarketList|productionList|doctrineList|synergyList|business\.advice/);
});

test("leaderboard copy and live data containers are confined to the leaders tab", () => {
  const start = html.indexOf('<section id="ratingScreen"');
  const end = html.indexOf('</section>', start);
  const rating = html.slice(start, end);
  assert.match(rating, /Эта неделя/);
  assert.match(rating, /За всё время/);
  assert.match(rating, /TP/);
  assert.match(rating, /id="weeklyLeaderboard"/);
  assert.match(rating, /id="allTimeLeaderboard"/);
  assert.match(rating, /id="weeklyPlayerRank"/);
  assert.match(rating, /id="allTimePlayerRank"/);
  assert.match(rating, /id="leaderboardOwnRank"/);
  assert.match(rating, /Подключи Telegram/);
  assert.match(html, /<strong>0\.10\.0<\/strong>/);
});


test("home screen prioritizes capital, passive income, level progress and one recommended next action", () => {
  const homeStart=html.indexOf('<section id="homeScreen"');
  const homeEnd=html.indexOf('<section id="businessScreen"',homeStart);
  const home=html.slice(homeStart,homeEnd);
  assert.match(home,/id="balance"/);
  assert.match(home,/id="income"/);
  assert.match(home,/id="levelProgressBar"/);
  assert.match(home,/id="tapRewardValue"/);
  assert.match(home,/id="goalTitle"/);
  assert.match(home,/id="goalStatus"/);
  assert.match(home,/id="goalAction"/);
  assert.ok(home.indexOf('class="tap-panel"') < home.indexOf('class="hero"'));
  assert.doesNotMatch(home,/id="lifetime"/);
  assert.doesNotMatch(home,/id="incomeMinute"/);
  assert.match(source,/function renderGoal\(\)/);
  assert.match(source,/rankInvestmentCandidates\(catalog/);
  assert.doesNotMatch(source,/button\.dataset\.action=available\?"buy":"tap"/);
  assert.match(source,/const readyActionKey=best\.type==="buy"\?\(owned\(best\.id\)\?"business\.action\.more":"business\.action\.open"\):"business\.action\.upgrade"/);
  assert.match(source,/function openRecommendedBusiness\(\)/);
  assert.match(source,/\$\("goalAction"\)\.addEventListener\("click",buyRecommendedGoal\)/);
  assert.doesNotMatch(home,/id="homeBusinesses"/);
  assert.doesNotMatch(source,/renderBusiness\("homeBusinesses"/);
  assert.match(source,/\$\("tapButton"\)\.addEventListener\("click",tap\)/);
  assert.match(source,/if\(active\)el\.setAttribute\("aria-current","page"\)/);
  assert.match(match[1],/achievements\.mjs\?v=0\.7\.7/);
  assert.match(html,/<strong>0\.10\.0<\/strong>/);
});


test("save failures are visible and imports only replace progress after a successful write", () => {
  assert.match(match[1], /save-storage\.mjs\?v=0\.7\.6/);
  assert.match(html, /id="saveStatus"/);
  assert.ok(source.includes('node.textContent=localeController.t(statusKey)'));
  assert.match(source, /function setSaveStatus\(saved,persistent=localStorage\.persistent\)/);
  assert.match(source, /function save\(\)\{try\{saveStoredState\(localStorage,storageKey,state\);localSaveExists=true;setSaveStatus\(true,localStorage\.persistent\);/);
  assert.match(source, /catch\(e\)\{setSaveStatus\(false\);if\(!saveFailureAnnounced\)/);
  const persistAt = source.indexOf("saveStoredState(localStorage,storageKey,restored)");
  const applyAt = source.indexOf("state=restored;setSaveStatus(true)", persistAt);
  assert.ok(persistAt >= 0 && applyAt > persistAt, "restored state must be persisted before replacing the active state");
  assert.match(source, /clearLocalServerRevision\(\);localSaveExists=true;\s*state=restored/);
  const resetPersistAt = source.indexOf("resetStoredState(localStorage,storageKey,fresh)");
  const resetApplyAt = source.indexOf("state=fresh;", resetPersistAt);
  assert.ok(resetPersistAt >= 0 && resetApplyAt > resetPersistAt, "reset state must only become active after the fresh snapshot is written");
});


test("frontend preserves future save timestamps while taps remain cooldown-free", () => {
  assert.match(match[1], /daily-rules\.mjs\?v=0\.7\.8/);
  assert.match(source, /sanitizeSavedTimestamp\(raw\.lastAt,now\)/);
  assert.match(source, /sanitizeSavedTimestamp\(raw\.lastTapAt,0\)/);
  assert.doesNotMatch(source, /isTapAllowed\(state\.lastTapAt,now\)/);
  assert.equal((source.match(/state\.lastAt=Math\.max\(state\.lastAt,now\)/g) || []).length, 2);
});


test("mobile game taps do not trigger double-tap zoom while pinch zoom remains available", () => {
  assert.match(html, /name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/);
  assert.match(html, /\.tap-button\{[^}]*touch-action:manipulation/);
  assert.doesNotMatch(html, /html\{[^}]*touch-action:manipulation/);
  assert.doesNotMatch(html, /maximum-scale\s*=\s*1|user-scalable\s*=\s*no/);
});


test("0.8.0 visual foundation remains available beneath the current game-first art direction", () => {
  assert.match(html, /Founder's Ledger art direction/);
  assert.match(html, /\.hero/);
  assert.match(html, /\.business/);
  assert.match(html, /\.research/);
  assert.match(html, /\.quest/);
  assert.match(html, /\.nav/);
  assert.match(html, /EMPIRE ARCADE/);
  assert.match(html, /ИДЕЯ · ДЕЛО · РОСТ/);
  assert.match(html, /<strong>0\.10\.0<\/strong>/);
});


test("0.8.1 gives business, research, daily tasks and achievements distinct ledger indexing", () => {
  for (const selector of [".business-list{counter-reset:portfolio-entry", ".business:before", ".research-list{counter-reset:research-entry", ".research:before", ".quest-list{counter-reset:daily-task", ".quest:before", "#achievementList{", ".achievement:before"]) {
    assert.ok(html.includes(selector), `missing folio index treatment: ${selector}`);
  }
  assert.match(html, /DAILY\\A DISPATCH/);
  assert.match(html, /grid-template-columns:minmax\(0,1fr\) 116px/);
  assert.match(html, /<strong>0\.10\.0<\/strong>/);
});


test("0.9.7 applies the new game palette to the native shell and brand", () => {
  assert.match(html, /name="theme-color" content="#f5f7f2"/);
  assert.match(html, /--bg:#11130f/);
  assert.match(html, /--cyan:#c9f36b/);
  assert.match(html, /\.brand-mark:after/);
  assert.match(html, /content:"FOLIO 001"/);
  assert.match(html, /tg\.setHeaderColor\("#f5f7f2"\)/);
  assert.match(html, /tg\.setBackgroundColor\("#f4f7f2"\)/);
  assert.match(html, /daily-big" aria-hidden="true">◈/);
  assert.match(html, /ranking-empty \.big/);
  assert.match(html, /<strong>0\.10\.0<\/strong>/);
});


test("0.8.3 renders bespoke sector seals and preserves portfolio folio indexing", () => {
  assert.ok(html.includes("function businessEmblem(id)"));
  for (const id of ["kiosk","market","workshop","restaurant","factory","tech","tower","space"]) {
    assert.ok(html.includes(id + ":"));
  }
  assert.ok(html.includes("businessEmblem(item.id)"));
  assert.ok(html.includes(".business .biz-icon:after"));
  assert.ok(html.includes(".business .biz-icon svg"));
  assert.ok(html.includes("<strong>0.10.0</strong>"));
});


test("0.8.7 organizes the design system into explicit cascade layers and gives upgrades five visual steps", () => {
  assert.match(html, /@layer foundation, ledger, folio, identity, sectors, progression, ranking, dossier, portfolio, research, arcade, researchstudio, gamefeel, homeworld, ventures, holdingart, venturepolish, dailyplay, profileworld, navigation, leaderboard, districtindex, cityatlas, accessibility, empireart, founderportrait0926, empirestudio0927, imperialatelier0928;/);
  for (const layer of ["foundation", "ledger", "folio", "identity", "sectors", "progression", "ranking"]) {
    assert.match(html, new RegExp("@layer " + layer + "\\s*\\{"));
  }
  assert.match(html, /\.business \.progress-wrap:after/);
  assert.match(html, /repeating-linear-gradient\([\s\S]*?20% - 1px[\s\S]*?20%/);
  assert.match(html, /<strong>0\.10\.0<\/strong>/);
});


test("0.8.7 gives the Leaders screen an original Empire Register layout without fabricating leaderboard data", () => {
  assert.match(html, /@layer foundation, ledger, folio, identity, sectors, progression, ranking, dossier, portfolio, research, arcade, researchstudio, gamefeel, homeworld, ventures, holdingart, venturepolish, dailyplay, profileworld, navigation, leaderboard, districtindex, cityatlas, accessibility, empireart, founderportrait0926, empirestudio0927, imperialatelier0928;/);
  assert.match(html, /class="ranking-register"/);
  assert.match(html, /class="register-seal"/);
  assert.match(html, /class="panel ranking-sheet ranking-weekly"/);
  assert.match(html, /class="panel ranking-sheet ranking-alltime"/);
  assert.match(html, /class="ranking-index"/);
  assert.match(html, /class="empty-kicker"/);
  assert.match(html, /Подключи Telegram/);
  assert.match(html, /id="weeklyLeaderboard"/);
  assert.match(html, /id="allTimeLeaderboard"/);
  assert.match(html, /#ratingScreen \.ranking-sheet/);
  assert.match(html, /#ratingScreen \.ranking-empty/);
  assert.match(html, /<strong>0\.10\.0<\/strong>/);
});


test("0.8.7 gives the Profile tab an original Owner's Dossier while preserving every existing save control", () => {
  const start=html.indexOf('<section id="profileScreen"');
  const end=html.indexOf('</section>',start);
  const profile=html.slice(start,end);
  assert.ok(html.includes("@layer foundation, ledger, folio, identity, sectors, progression, ranking, dossier, portfolio, research, arcade, researchstudio, gamefeel, homeworld, ventures, holdingart, venturepolish, dailyplay, profileworld, navigation, leaderboard, districtindex, cityatlas, accessibility, empireart, founderportrait0926, empirestudio0927, imperialatelier0928;"));
  assert.ok(html.includes("@layer dossier {"));
  for (const token of ['class="dossier-masthead"','class="owner-plate"','class="dossier-seal"','class="dossier-ledger"','class="backup-register"','class="reset-register"']) {
    assert.ok(profile.includes(token), `missing dossier structure: ${token}`);
  }
  for (const id of ["profileAvatar","profileName","profileLevel","profileEarned","profileTaps","profileBuys","profileResearch","profileIncome","saveMode","saveStatus","exportSave","importSave","saveImportInput","resetButton"]) {
    assert.ok(profile.includes(`id="${id}"`), `missing preserved profile control: ${id}`);
  }
  assert.ok(profile.includes("Серверная синхронизация для этого сохранения ещё не включена"));
  assert.ok(html.includes("#profileScreen .dossier-ledger-row"));
  assert.ok(html.includes("#profileScreen .backup-register"));
  assert.ok(html.includes('<strong>0.10.0</strong>'));
});


test("removed research register is not rendered in the business tab", () => {
  const start = html.indexOf('id="businessScreen"');
  const end = html.indexOf('id="tasksScreen"', start);
  const business = html.slice(start, end);
  assert.match(business, /id="allBusinesses"/);
  assert.doesNotMatch(business, /research-register|researchRegisterTitle|researchList/);
  assert.match(source, /function renderResearch\(\)/);
});

test("0.9.7 gives the business portfolio an Empire Holdings register and readable asset states", () => {
  const start=html.indexOf('<section id="businessScreen"');
  const end=html.indexOf('</section>',start);
  const business=html.slice(start,end);
  assert.match(html, /@layer foundation, ledger, folio, identity, sectors, progression, ranking, dossier, portfolio, research, arcade, researchstudio, gamefeel, homeworld, ventures, holdingart, venturepolish, dailyplay, profileworld, navigation, leaderboard, districtindex, cityatlas, accessibility, empireart, founderportrait0926, empirestudio0927, imperialatelier0928;/);
  for (const token of ['class="portfolio-register"','ТВОЙ ГОРОД','БИЗНЕС','id="portfolioRegisterTitle"','class="portfolio-register-seal"','class="portfolio-register-ledger"','id="businessCount2"','id="income2"','id="level2"','id="allBusinesses"']) {
    assert.ok(business.includes(token), `missing portfolio register element: ${token}`);
  }
  assert.ok(html.includes("const holdingStatus=levelLocked?"));
  assert.ok(html.includes('class="biz-record"'));
  assert.ok(html.includes('class="biz-state"'));
  assert.ok(html.includes('#businessScreen .business-list{counter-reset:portfolio-entry;display:grid;gap:0'));
  assert.ok(html.includes('#businessScreen .portfolio-register-ledger'));
  assert.ok(html.includes('<strong>0.10.0</strong>'));
});


test("0.9.7 replaces bureaucratic ledger styling with a distinctive game-first visual language", () => {
  assert.match(html, /family=Outfit/);
  assert.match(html, /--bg:#11130f/);
  assert.match(html, /--cyan:#c9f36b/);
  assert.match(html, /EMPIRE ARCADE/);
  assert.match(html, /СЛЕДУЮЩИЙ ШАГ/);
  assert.match(html, /Открывай новые места. Каждое приносит монеты/);
  assert.match(html, /#businessScreen/);
  assert.match(html, /prefers-reduced-motion:reduce/);
  assert.match(html, /<strong>0\.10\.0<\/strong>/);
});


test("0.9.7 gives the Home screen a bespoke city centerpiece and clearer game-first hierarchy", () => {
  const start=html.indexOf('<section id="homeScreen"');
  const end=html.indexOf('<section id="businessScreen"',start);
  const home=html.slice(start,end);
  assert.ok(home.includes('class="hero-art"'));
  assert.ok(home.includes('viewBox="0 0 420 230"'));
  assert.ok(home.includes('class="city-beacon"'));
  assert.ok(home.includes('id="balance"'));
  assert.ok(home.includes('id="income"'));
  assert.ok(home.includes('id="level"'));
  assert.ok(home.includes('id="levelProgressBar"'));
  assert.ok(home.includes('id="businessCount"'));
  assert.ok(home.includes('id="tapRewardValue"'));
  assert.ok(home.includes('id="goalTitle"'));
  assert.ok(home.includes('id="goalStatus"'));
  assert.ok(home.includes('id="tapButton"'));
  assert.ok(home.includes('class="tap-mascot"'));
  assert.match(html, /@layer homeworld\s*\{/);
  assert.match(html, /#homeScreen \.home-stats \.stat\+\.stat/);
  assert.match(html, /#homeScreen \.tap-button:active/);
  assert.match(html, /@media\(prefers-reduced-motion:reduce\)\{#homeScreen \.city-beacon/);
  assert.ok(home.includes('<span data-i18n="mine.offline">Пока тебя нет — до</span> <strong data-i18n="mine.offlineCap">5 часов</strong>'));
  assert.match(source, /localeController\.t\("goal\.bestInvestmentCopy",\{/);
});


test("0.9.7 gives all eight businesses bespoke sector artwork and preserves their live actions", () => {
  const script=source.slice(source.indexOf("function businessEmblem(id)"),source.indexOf("function chooseDoctrine(id)"));
  for (const id of ["kiosk","market","workshop","restaurant","factory","tech","tower","space"]) {
    assert.ok(script.includes(id + ":"));
    assert.ok(html.includes(".business.biz-" + id));
  }
  assert.match(script, /function businessEmblem\(id\)/);
  assert.match(script, /viewBox="0 0 64 64"/);
  assert.match(script, /class="business biz-\x27\+item\.id\+\x27/);
  assert.match(script, /data-buy="\x27\+item\.id\+\x27"/);
  assert.match(script, /data-upgrade="\x27\+item\.id\+\x27"/);
  assert.match(script, /const upgradeAction=qty/);
  assert.match(script, /const progress=qty/);
  assert.match(source, /localeController\.t\('business\.payback'\)/);
  assert.match(html, /@layer ventures\s*\{/);
  assert.match(html, /#businessScreen \.business \.biz-icon svg/);
  assert.match(html, /#businessScreen \.business\.biz-space/);
  assert.match(html, /@media\(max-width:340px\)/);
  assert.match(html, /prefers-reduced-motion:reduce\)\{#businessScreen \.business/);
  assert.match(html, /<strong>0\.10\.0<\/strong>/);
});


test("0.9.7 upgrades the eight business illustrations into distinct miniature places", () => {
  const script=source.slice(source.indexOf("function businessEmblem(id)"),source.indexOf("function chooseDoctrine(id)"));
  const expected=["kiosk","market","workshop","restaurant","factory","tech","tower","space"];
  for (const id of expected) {
    assert.ok(script.includes(id + ":"));
  }
  assert.match(script,/const scene=drawings\[id\]||drawings\.kiosk/);
  assert.match(script,/class="business-art" viewBox="0 0 64 64"/);
  assert.match(script,/<circle cx="47" cy="16" r="12" fill="currentColor"/);
  assert.match(html,/@layer holdingart\s*\{/);
  assert.match(html,/#businessScreen \.business \.biz-icon:before/);
  assert.match(source, /localeController\.t\('business\.status\.level'/);
  assert.match(source, /localeController\.t\('business\.status\.working'\)/);
  assert.match(source, /localeController\.t\('business\.status\.available'\)/);
  assert.match(html,/<strong>0\.10\.0<\/strong>/);
});



test("research cards render all dynamic copy through the shared locale controller", () => {
  assert.match(source, /localeController\.t\('research\.'\+item\.id\+'\.name'\)/);
  assert.match(source, /localeController\.t\('research\.'\+item\.id\+'\.desc'\)/);
  assert.match(source, /localeController\.t\('research\.'\+item\.id\+'\.effect'\)/);
  assert.match(source, /localeController\.t\('research\.state\.unlock'/);
  assert.match(source, /localeController\.t\('research\.step'/);
});

test("0.9.7 turns the business catalogue into a city district list with clear affordability states", () => {
  assert.ok(html.includes("@layer venturepolish {"));
  assert.ok(html.includes("#businessScreen .business-list{display:grid;gap:0"));
  assert.ok(html.includes("border-bottom:1px solid rgba(168,185,154,.13)"));
  assert.match(source, /localeController\.t\('business\.action\.invite'\)/);
  assert.match(source, /localeController\.t\('business\.status\.level'/);
  assert.match(source, /localeController\.t\('business\.payback'\)/);
  assert.ok(html.includes("ТВОЙ ГОРОД"));
  assert.ok(html.includes("Город растёт"));
  assert.ok(html.includes("<strong>0.10.0</strong>"));
});

test("0.9.7 preserves readable mobile controls and reduced-motion behavior in the business list", () => {
  assert.ok(html.includes("grid-template-columns:60px minmax(0,1fr) 88px"));
  assert.ok(html.includes("@media(max-width:390px)"));
  assert.ok(html.includes("@media(max-width:340px)"));
  assert.ok(html.includes("min-height:44px"));
  assert.ok(html.includes("prefers-reduced-motion:reduce"));
});


test("0.9.7 gives daily quests visible progress and restores their individual game icons", () => {
  assert.ok(html.includes("@layer dailyplay {"));
  assert.ok(html.includes("class=\"quest-meter\" role=\"progressbar\""));
  assert.ok(html.includes("Math.min(100,Math.max(0,q.target>0?(q.value/q.target)*100:0))"));
  assert.ok(html.includes("#tasksScreen .quest .quest-icon{width:32px;height:32px;display:grid"));
  assert.ok(html.includes("#tasksScreen .quest:before{content:none}"));
  assert.ok(html.includes("Монеты за возвращение"));
  assert.ok(html.includes("Каждый день — шаг вперёд"));
  assert.ok(html.includes("<strong>0.10.0</strong>"));
});

test("0.9.7 unifies daily goals and leaderboard screens with the City Districts visual language", () => {
  assert.ok(html.includes("#tasksScreen .daily-card{"));
  assert.ok(html.includes("#tasksScreen .claim-btn.ready{"));
  assert.ok(html.includes("#ratingScreen .register-main strong{color:#f4f4e9"));
  assert.ok(html.includes("#ratingScreen .ranking-empty{border:1px dashed"));
  assert.ok(html.includes("Результаты за текущую неделю."));
  assert.ok(html.includes("Общий рейтинг пока не подключён")==false);
  assert.ok(html.includes("serverGameClient.getLeaderboard(\"weekly\")"));
  assert.ok(html.includes("serverGameClient.getLeaderboard(\"all-time\")"));
  assert.ok(html.includes("prefers-reduced-motion:reduce){#tasksScreen .quest-meter span{transition:none}}"));
});


test("0.9.7 gives the Profile a player-first identity while preserving local-save honesty and controls", () => {
  const start=html.indexOf('<section id="profileScreen"');
  const end=html.indexOf('</section>',start);
  const profile=html.slice(start,end);
  for (const token of ['Мой путь','Как растёт твоя империя','ТВОЙ ПУТЬ','ТВОИ РЕЗУЛЬТАТЫ','Сохранить игру','Сохранить игру','Начать заново']) assert.ok(profile.includes(token), 'missing player-first profile copy: '+token);
  for (const id of ["profileAvatar","profileName","profileLevel","profileEarned","profileTaps","profileBuys","profileResearch","profileIncome","saveMode","saveStatus","exportSave","importSave","saveImportInput","resetButton"]) assert.ok(profile.includes('id="'+id+'"'));
  assert.ok(html.includes("@layer profileworld {"));
  assert.ok(html.includes("#profileScreen .owner-monogram"));
  assert.ok(profile.includes("Серверная синхронизация для этого сохранения ещё не включена"));
});

test("0.9.7 gives all five navigation destinations a consistent accessible line-art icon family", () => {
  const start=html.indexOf('<nav class="nav"');
  const end=html.indexOf('</nav>',start);
  const nav=html.slice(start,end);
  for (const tab of ["home","business","tasks","friends","rating"]) assert.ok(nav.includes('data-tab="'+tab+'"'));
  assert.equal((nav.match(/<svg viewBox="0 0 24 24">/g)||[]).length,5);
  assert.equal((nav.match(/aria-controls=/g)||[]).length,5);
  assert.ok(html.includes("@layer navigation {"));
  assert.ok(html.includes(".nav-btn.active:before"));
  assert.ok(html.includes("prefers-reduced-motion:reduce){.nav-btn,.nav-btn:before{transition:none}}"));
});


test("0.9.7 rebuilds the Leaders tab as two clear competition formats without fabricating live rankings", () => {
  const start=html.indexOf('<section id="ratingScreen"');
  const end=html.indexOf('</section>',start);
  const rating=html.slice(start,end);
  for(const token of ['Лидеры империи','Эта неделя','За всё время','НЕДЕЛЬНЫЙ ЗАЧЁТ','ОБЩИЙ ЗАЧЁТ','TP — очки рейтинга','weeklyLeaderboard','allTimeLeaderboard','Недельный и общий рейтинги загружаются']) assert.ok(rating.includes(token), 'missing leaderboard detail: '+token);
  assert.ok(rating.includes('Сброс в понедельник · UTC'));
  assert.ok(rating.includes('Нельзя')===false);
  assert.ok(html.includes('@layer leaderboard {'));
  assert.ok(html.includes('#ratingScreen .ranking-weekly{border-left-color:#c9f36b'));
  assert.ok(html.includes('#ratingScreen .ranking-empty .big svg'));
  assert.equal((rating.match(/ranking-sheet/g)||[]).length,3);
  assert.ok(rating.includes('id="listingPointsBalance"'));
  assert.ok(rating.includes('id="listingPointsHistory"'));
  assert.equal((rating.match(/ranking-empty/g)||[]).length,1);
});

test("0.9.7 repairs Profile statistics row semantics and preserves all dynamic value targets", () => {
  const start=html.indexOf('<section id="profileScreen"');
  const end=html.indexOf('</section>',start);
  const profile=html.slice(start,end);
  for(const id of ['profileTaps','profileBuys','profileResearch','profileIncome']) {
    const i=profile.indexOf('id="'+id+'"');
    assert.ok(i>0);
    const before=profile.slice(Math.max(0,i-100),i);
    assert.ok(before.includes('</span>'), id+' must be outside its label span');
  }
  assert.equal((profile.match(/<div class="dossier-ledger-row"/g)||[]).length,5);
  assert.ok(profile.includes('id="profileEarned"'));
});


test("research progression logic remains intact without the removed business panel", () => {
  assert.ok(html.includes("@layer researchstudio {"));
  for (const id of ["automation","marketing","logistics"]) {
    assert.ok(html.includes("research-"+id));
    assert.ok(html.includes("research-"+id+"{border-left-color"));
  }
  const businessStart = html.indexOf('id="businessScreen"');
  const businessEnd = html.indexOf('id="tasksScreen"', businessStart);
  assert.doesNotMatch(html.slice(businessStart, businessEnd), /МАСТЕРСКАЯ ГОРОДА|Новые возможности/);
  assert.match(source, /localeController\.t\('research\.state\.available'\)/);
  assert.match(source, /localeController\.t\('research\.state\.complete'\)/);
  assert.match(source, /localeController\.t\('research\.state\.need'/);
  assert.ok(source.includes('localeController.t("research.levelAria"'));
  assert.ok(html.includes('aria-valuenow="'));
  assert.match(source, /localeController\.t\('research\.step'/);
  assert.ok(html.includes("data-research=\"'+item.id+'\""));
  assert.ok(html.includes("@media(max-width:390px)"));
  assert.ok(html.includes("@media(max-width:340px)"));
  assert.ok(html.includes("prefers-reduced-motion:reduce){#businessScreen .research{transition:none}}"));
});

test("0.9.9 preserves all research mechanics, IDs and level progression", () => {
  assert.match(source, /const researchCatalog = RESEARCH_CATALOG/);
  assert.match(catalogSource, /id: "automation"/);
  for (const id of ["automation","marketing","logistics"]) assert.ok(catalogSource.includes('id: "'+id+'"'));
  assert.ok(source.includes("function buyResearch(id)"));
  assert.equal((source.match(/researchCost\(state,item\)/g) || []).length, 2);
  assert.doesNotMatch(source, /researchCost\(item\)/);
  assert.ok(source.includes("state.research[id]=tier+1"));
  assert.ok(source.includes('researchBtn.dataset.research'));
  assert.ok(html.includes('<strong>0.10.0</strong>'));
});


test("Empire Arcade is the active base layer above legacy styling and below screen-specific design", () => {
  const declaration = html.match(/@layer ([^;]+);/)?.[1];
  assert.ok(declaration, "the design cascade must declare its layer order");
  const order = declaration.split(", ");
  const legacy = ["foundation", "ledger", "folio", "identity", "sectors", "progression", "ranking", "dossier", "portfolio", "research"];
  const refinements = ["researchstudio", "gamefeel", "homeworld", "ventures", "holdingart", "venturepolish", "dailyplay", "profileworld", "navigation", "leaderboard"];
  assert.ok(order.indexOf("arcade") > order.indexOf("research"), "Empire Arcade must override legacy ledger foundations");
  for (const layer of legacy) assert.ok(order.indexOf(layer) < order.indexOf("arcade"), layer + " must remain below the active game identity");
  for (const layer of refinements) assert.ok(order.indexOf(layer) > order.indexOf("arcade"), layer + " must remain a deliberate screen/component refinement");
  assert.ok(order.indexOf("researchstudio") < order.indexOf("gamefeel"));
  const arcadeStart = html.indexOf("@layer arcade {");
  const gamefeelStart = html.indexOf("@layer gamefeel {");
  assert.ok(arcadeStart > 0 && gamefeelStart > arcadeStart, "arcade base styles must precede component polish blocks");
  assert.ok(html.slice(arcadeStart, gamefeelStart).includes("--bg:#11130f"));
  assert.ok(html.slice(arcadeStart, gamefeelStart).includes("--cyan:#c9f36b"));
  assert.ok(html.slice(arcadeStart, gamefeelStart).includes(".business{"));
});


test("0.9.9 explicitly orders the research studio layer inside the design cascade", () => {
  const order = html.match(/@layer ([^;]+);/)?.[1]?.split(", ");
  assert.ok(order, "the design cascade must declare its layer order");
  assert.ok(order.includes("researchstudio"), "research studio must not become an implicit top-priority layer");
  assert.ok(order.indexOf("research") < order.indexOf("researchstudio"));
  assert.ok(order.indexOf("researchstudio") < order.indexOf("gamefeel"));
  assert.ok(html.includes("@layer researchstudio {"));
});

test("0.9.10 daily reward uses a true responsive two-column layout", () => {
  assert.match(html, /#tasksScreen \.daily-card\{display:grid;grid-template-columns:minmax\(0,1fr\) 116px/);
  assert.match(html, /#tasksScreen \.daily-card>div:last-child\{display:grid;justify-items:end;align-content:center;gap:8px/);
  assert.match(html, /#tasksScreen \.daily-card \.primary-btn\{width:100%;min-width:0;white-space:nowrap\}/);
  assert.match(html, /@media\(max-width:390px\)[\s\S]*?#tasksScreen \.daily-card\{grid-template-columns:minmax\(0,1fr\) 104px/);
  assert.ok(html.includes("<strong>0.10.0</strong>"));
});


test("0.9.10 loads every typography family used by the Empire Arcade design system", () => {
  assert.match(html, /family=IBM\+Plex\+Mono:wght@400;500;600;700/);
  assert.match(html, /family=Manrope:wght@400;500;600;700;800/);
  assert.match(html, /family=Outfit:wght@400;500;600;700;800/);
  for (const unloaded of ["DM Sans", "IBM Plex Sans", "Playfair Display"]) {
    assert.equal(html.includes(unloaded), false, "unloaded font family remains referenced: " + unloaded);
  }
  assert.match(html, /body\{font-family:"Outfit","Manrope",sans-serif/);
  assert.ok(html.includes("<strong>0.10.0</strong>"));
});

test("0.9.10 uses the original skyline emblem as the TYCOON EMPIRE brand signature", () => {
  const headerStart = html.indexOf('<header class="top">');
  const headerEnd = html.indexOf('</header>', headerStart);
  const header = html.slice(headerStart, headerEnd);
  assert.match(header, /class="brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24"/);
  assert.match(header, /<path d="M3\.5 20\.5h17M4\.5 20V12l4-2\.2V20M10 20V7\.5l4-2\.2V20M15\.5 20V3\.5l4 2\.2V20"/);
  assert.match(html, /\.brand-mark svg\{display:block;width:27px;height:27px;overflow:visible\}/);
});


test("0.9.15 provides consistent accessible touch targets and brand-native keyboard focus", () => {
  const order = html.match(/@layer ([^;]+);/)?.[1]?.split(", ");
  assert.ok(order, "the design cascade must declare its layer order");
  assert.ok(order.includes("accessibility"));
  assert.ok(order.indexOf("leaderboard") < order.indexOf("accessibility"));
  assert.ok(html.includes("@layer accessibility {"));
  assert.match(html, /button:not\(\.tap-button\):not\(\.nav-btn\)\{min-height:44px\}/);
  assert.match(html, /summary\{min-height:44px\}/);
  assert.match(html, /:where\(button,summary,a,input,select,textarea,\[tabindex\]\):focus-visible\{[\s\S]*?outline:2px solid #d7f58d/);
  assert.match(html, /@media\(forced-colors:active\)[\s\S]*?outline:2px solid Highlight/);
  assert.ok(html.includes("<strong>0.10.0</strong>"));
});


test("0.9.15 numbers all eight business plots as one coherent city district register", () => {
  assert.ok(html.includes("@layer districtindex {"));
  assert.match(html, /leaderboard, districtindex, cityatlas, accessibility, empireart, founderportrait0926, empirestudio0927, imperialatelier0928;/);
  assert.match(html, /#businessScreen \.business-list,#homeScreen #homeBusinesses\{counter-reset:empire-district\}/);
  assert.match(html, /#businessScreen \.business,#homeScreen #homeBusinesses \.business\{counter-increment:empire-district\}/);
  assert.match(html, /content:counter\(empire-district,decimal-leading-zero\)/);
  assert.match(html, /#businessScreen \.business \.biz-icon:after,#homeScreen #homeBusinesses \.biz-icon:after\{right:2px;bottom:2px;min-width:18px;height:13px/);
  const script=source.slice(source.indexOf("function businessEmblem(id)"),source.indexOf("function chooseDoctrine(id)"));
  for (const id of ["kiosk","market","workshop","restaurant","factory","tech","tower","space"]) {
    assert.ok(script.includes(id + ":"), "missing district artwork: " + id);
  }
  assert.ok(html.includes("<strong>0.10.0</strong>"));
});

test("0.9.15 keeps district numbering in the Business register after removing home purchase previews", () => {
  assert.match(html, /#businessScreen \.business-list,#homeScreen #homeBusinesses\{counter-reset:empire-district\}/);
  assert.match(html, /#businessScreen \.business,#homeScreen #homeBusinesses \.business\{counter-increment:empire-district\}/);
  assert.match(html, /#businessScreen \.business \.biz-icon:after,#homeScreen #homeBusinesses \.biz-icon:after/);
  assert.match(html, /#homeScreen #homeBusinesses \.business\.biz-kiosk\{--biz-accent:#e3bd78\}/);
  assert.match(html, /#homeScreen #homeBusinesses \.business\.biz-space\{--biz-accent:#b9a8df\}/);
  assert.doesNotMatch(html, /renderBusiness\("homeBusinesses",3\)/);
  assert.ok(html.includes("<strong>0.10.0</strong>"));
});


test("0.9.15 renders a connected city parcel plan with truthful ownership density", () => {
  assert.match(html, /id="atlasSubline"/);
  assert.match(html, /План восьми районов империи/);
  assert.match(html, /#homeScreen \.atlas-lot\.stage-2/);
  assert.match(html, /#homeScreen \.atlas-lot\.stage-3/);
  assert.match(source, /const total=catalog\.reduce\(\(sum,item\)=>sum\+owned\(item\.id\),0\)/);
  assert.match(source, /const stage=qty>=5\?"stage-3":qty>=2\?"stage-2":qty\?"stage-1":""/);
  assert.match(source, /countLabel=qty\?localeController\.t\("mine\.cityCount\.owned"/);
  assert.match(source, /localeController\.t\("mine\.cityState\.locked",\{level:item\.unlock\}\)/);
  assert.match(source, /renderDistrictAtlas\(\);renderBusiness\("allBusinesses"\)/);
  assert.doesNotMatch(source, /renderBusiness\("homeBusinesses"/);
  assert.ok(html.includes("<strong>0.10.0</strong>"));
  assert.match(html, /@media\(max-width:390px\)/);
  assert.match(html, /@media\(max-width:340px\)/);
});


test("0.9.18 keeps district names readable and raises compact UI text above micro-label sizes", () => {
  assert.match(html, /#homeScreen \.atlas-lot-name\{[\s\S]*?white-space:normal[\s\S]*?-webkit-line-clamp:2/);
  assert.match(html, /#homeScreen \.atlas-lot-index,#homeScreen \.atlas-lot-count\{font-size:8px/);
  assert.match(html, /#businessScreen \.research \.research-level\{font-size:8\.5px/);
  assert.match(html, /#businessScreen \.research \.research-btn \.buy-cost\{font-size:9px/);
  assert.match(html, /#ratingScreen \.ranking-sheet \.badge\{font-size:8px/);
  assert.match(html, /#tasksScreen \.claim-btn\{font-size:9px/);
  assert.ok(html.includes("<strong>0.10.0</strong>"));
});


test("0.9.18 keeps the clicker first and routes the Next Step action to Business", () => {
  const start = html.indexOf('<section id="homeScreen"');
  const end = html.indexOf('<section id="businessScreen"', start);
  const home = html.slice(start, end);
  assert.ok(home.indexOf('class="tap-panel"') < home.indexOf('class="hero"'));
  assert.ok(home.indexOf('id="tapButton"') < home.indexOf('id="balance"'));
  assert.ok(home.includes('id="goalStatus"'));
  assert.match(home, /id="goalAction"/);
  assert.match(source,/status\.textContent=available[\s\S]*?localeController\.t\(readyActionKey\)[\s\S]*?:\s*best\.type==="buy"\s*\?\s*localeController\.t\("goal\.saveCapital"\)\s*:\s*localeController\.t\("goal\.saveUpgrade"\)/);
  assert.match(source, /function openRecommendedBusiness\(\)/);
  assert.match(source, /\$\("tapButton"\)\.addEventListener\("click",tap\)/);
  assert.ok(html.includes("<strong>0.10.0</strong>"));
});


test("0.9.26 restores the factory illustration as the sole animated tap target", () => {
  const start = html.indexOf('<section id="homeScreen"');
  const end = html.indexOf('<section id="businessScreen"', start);
  const home = html.slice(start, end);
  assert.match(home, /<button class="tap-button mascot-button" id="tapButton"/);
  assert.ok(home.includes('<img class="tap-mascot" src="./assets/empire-factory.svg?v=20261222-flagship1"'));
  assert.doesNotMatch(home, /capital-sigil/);
  assert.match(html, /@layer founderportrait0926/);
  assert.ok(html.includes("#homeScreen .tap-button.mascot-button.is-hit .tap-mascot{animation:founder-impact-0926"));
  assert.match(html, /@media\(prefers-reduced-motion:reduce\)[\s\S]*?\.tap-mascot\{animation:none\}/);
  assert.match(source, /\$\("tapButton"\)\.addEventListener\("click",tap\)/);
  assert.match(source, /function tap\(\)[\s\S]*?playTapFeedback\(reward\)/);
  assert.ok(home.includes("Нажимай на фабрику, чтобы пополнять капитал."));
  assert.ok(home.includes('aria-label="Фабрика империи — главный кликер"'));
  assert.ok(home.includes('aria-label="Нажать на фабрику и получить капитал"'));
});


test("0.9.26 gives every business district a bespoke wide architectural scene without changing its economy", () => {
  const script=source.slice(source.indexOf("function businessScene(id)"),source.indexOf("function renderBusiness(containerId,limit)"));
  for (const id of ["kiosk","market","workshop","restaurant","factory","tech","tower","space"]) assert.ok(script.includes(id+":"), "missing district scene "+id);
  assert.match(script,/class="biz-landscape" viewBox="0 0 360 132"/);
  assert.ok(source.includes('class="biz-scene" aria-hidden="true">') && source.includes("businessScene(item.id)"));
  assert.match(html,/#businessScreen \.business \.biz-scene\{grid-column:1\/-1/);
  assert.match(html,/#businessScreen \.business\.owned \.biz-scene/);
  assert.match(html,/#businessScreen \.business\.locked \.biz-scene/);
  assert.match(source,/const qty=owned\\(item\\.id\\),levelLocked=level\\(\\)<item\\.unlock,referralLocked=!!item\\.referralRequired&&referralCount<item\\.referralRequired,locked=levelLocked\\|\\|referralLocked,price=cost\\(item\\),afford=state\\.coins>=price/);
  assert.match(source,/data-buy=/);
  assert.match(source,/data-upgrade=/);
});

test("0.9.21 gives bottom navigation a clear selected marker and restrained touch feedback", () => {
  assert.ok(html.includes("@layer interactionpolish {"));
  assert.match(html, /\.nav-btn::before\{[\s\S]*?width:14px;height:2px/);
  assert.match(html, /\.nav-btn\.active::before\{opacity:1;transform:translateX\(-50%\) scaleX\(1\)\}/);
  assert.match(html, /\.nav-btn:active\{transform:translateY\(1px\) scale\(\.97\)/);
  assert.match(html, /@media\(prefers-reduced-motion:reduce\)\{[\s\S]*?\.nav-btn:active\{transform:none\}/);
  assert.match(html, /font-size:clamp\(8px,2\.3vw,9px\)/);
  assert.ok(html.includes("<strong>0.10.0</strong>"));
});


test("0.9.22 enlarges the founder clicker and provides repeatable animated tap feedback", () => {
  assert.ok(html.includes("@layer clickerquality {"));
  assert.match(html, /#homeScreen \.tap-button\.mascot-button\{[\s\S]*?width:min\(190px,48vw\);height:min\(190px,48vw\)/);
  assert.match(html, /@keyframes founder-press-0922/);
  assert.match(html, /@keyframes founder-spark-0922/);
  assert.doesNotMatch(source, /button\.dataset\.hitId/);
  assert.match(source, /button\.classList\.remove\("is-hit","feedback-active"\)/);
  assert.match(source, /if\(!reduceMotion\)void button\.offsetWidth/);
  assert.match(source, /button\.classList\.add\("is-hit","feedback-active"\)/);
  assert.match(source, /button\.addEventListener\("animationend"/);
  assert.match(source, /className="tap-spark"/);
  assert.match(html, /@media\(prefers-reduced-motion:reduce\)[\s\S]*?#homeScreen \.tap-spark\{animation:none;opacity:0\}/);
  assert.ok(html.includes("<strong>0.10.0</strong>"));
});


test("0.9.26 presents achievements as stateful empire milestones and keeps the factory tap copy accurate", () => {
  assert.ok(html.includes("@layer milestoneart0924 {"));
  assert.ok(html.includes("class=\"achievement '+(a.claimed?'is-claimed':a.unlocked?'is-ready':'is-locked')+'\">"));
  assert.match(html, /#tasksScreen #achievementList\{[\s\S]*?border-left:1px solid/);
  assert.match(html, /\.achievement\.is-claimed:before/);
  assert.match(html, /\.achievement\.is-ready:before/);
  assert.ok(html.includes("Нажимай на фабрику, чтобы пополнять капитал."));
  assert.ok(html.includes("<strong>0.10.0</strong>"));
});



test("0.9.26 restores the factory illustration as the actual animated click target", () => {
  assert.ok(html.includes('src="./assets/empire-factory.svg?v=20261222-flagship1"'));
  assert.ok(html.includes('class="tap-mascot"'));
  assert.ok(html.includes("@layer founderportrait0926"));
  assert.ok(html.includes("#homeScreen .tap-button.mascot-button.is-hit .tap-mascot{animation:founder-impact-0926"));
  assert.ok(source.includes('$("tapButton").addEventListener("click",tap)'));
  assert.ok(source.includes('button.classList.add("is-hit","feedback-active")'));
  assert.ok(html.includes("<strong>0.10.0</strong>"));
});


test("0.10.0 matches the factory tap target to the factory illustration proportions and keeps gameplay logic untouched", () => {
  assert.match(html, /aspect-ratio:15 \/ 16/);
  assert.match(html, /width:clamp\(196px,58vw,230px\)/);
  assert.match(html, /imperial-founder-impact-0928/);
  assert.match(html, /src="\.\/assets\/empire-factory\.svg\?v=20261222-flagship1"/);
  assert.match(source, /\$\("tapButton"\)\.addEventListener\("click",tap\)/);
  assert.match(source, /function tap\(\)/);
  assert.ok(html.includes("<strong>0.10.0</strong>"));
});

test("flagship factory artwork is a unified accessible industrial campus with no external asset dependencies", () => {
  const svg = readFileSync(new URL("../assets/empire-factory.svg", import.meta.url), "utf8");
  assert.match(svg, /viewBox="0 0 300 320"/);
  assert.match(svg, /aria-labelledby="title desc"/);
  assert.match(svg, /<title id="title">TYCOON EMPIRE/);
  assert.match(svg, /<desc id="desc">[\s\S]*?unified premium isometric factory campus/);
  for (const feature of ["id=\"front\"", "id=\"side\"", "id=\"steel\"", "id=\"glass\"", "id=\"gold\"", "Large connected silver exhaust pipes", "Two integrated exhaust stacks", "Safety railings", "Campus landscaping", "Front panoramic production glazing", "Front loading bay"]) {
    assert.ok(svg.includes(feature), "missing flagship factory feature: " + feature);
  }
  assert.doesNotMatch(svg, /<image\b|(?:href|src)\s*=\s*["']https?:/i, "factory artwork must remain self-contained");
  assert.match(svg, /<filter id="shadow"/);
  assert.match(svg, /<filter id="glow"/);
});

test("claimed daily quests disappear while completed-but-unclaimed quests remain available to collect", () => {
  assert.match(source,/const pending=qs\.filter\(q=>!state\.daily\.quests\[q\.id\]\)/);
  assert.match(source,/pending\.length\?pending\.map\(q=>/);
  assert.match(source,/localeController\.t\("tasks\.allDone"\)/);
  assert.match(source,/const qs=questItems\(\),done=qs\.filter\(q=>state\.daily\.quests\[q\.id\]\)\.length/);
  assert.match(source,/data-quest=/);
});

test("Next Step can buy the recommended business or upgrade directly when affordable", () => {
  const homeStart=html.indexOf('<section id="homeScreen"');
  const businessStart=html.indexOf('<section id="businessScreen"',homeStart);
  const home=html.slice(homeStart,businessStart);
  assert.doesNotMatch(home,/data-buy=|data-upgrade=|homeBusinesses/);
  assert.match(home,/id="goalAction"/);
  assert.match(source,/recommendedGoal=\{type:best\.type,id:best\.id,paybackSeconds:best\.paybackSeconds\}/);
  assert.match(source,/recommendedGoal=\{type:best\.type,id:best\.id,paybackSeconds:best\.paybackSeconds\}/);
  assert.match(source,/function syncGoalAction\(\)[\s\S]*?action\.textContent=affordable\?localeController\.t\(recommendedGoal\.type==="buy"\?"toast\.goalBuy":"toast\.goalUpgrade"\):localeController\.t\("toast\.goalToObject"\)/);
  assert.match(source,/function buyRecommendedGoal\(\)[\s\S]*?if\(goal\.type==="buy"\)buy\(goal\.id\);[\s\S]*?buyUpgrade\(goal\.id\)/);
  assert.match(source,/function openRecommendedBusiness\(\)/);
  assert.match(source,/row\.scrollIntoView\(/);
  assert.match(source,/row\.classList\.add\("is-recommended"\)/);
  assert.match(source,/data-business-id=/);
  assert.match(source,/\$\("goalAction"\)\.addEventListener\("click",buyRecommendedGoal\)/);
});

test("0.10.0 adds a Telegram referral desk with signed referral count and private invite link handling", () => {
  const friendsStart=html.indexOf('<section id="friendsScreen"');
  const friendsEnd=html.indexOf('</section>',friendsStart);
  const friends=html.slice(friendsStart,friendsEnd);
  assert.match(friends,/id="referralCount"/);
  assert.match(friends,/id="referralRewards"/);
  assert.match(friends,/id="referralShare"/);
  assert.match(source,/const API_BASE="https:\/\/tycoon-empire-api\.onrender\.com"/);
  assert.match(source,/Authorization:"tma "\+tg\.initData/);
  assert.ok(source.includes("buildTelegramReferralLink({"), "referral link must be built by the tested Telegram deep-link helper");
  assert.ok(source.includes('API_BASE+"/api/v1/referral-token"'), "referral token must be issued by the authenticated server");
  assert.ok(source.includes("startParam:tokenPayload?.startParam"), "deep links must use the server-signed referral token");
  assert.ok(source.includes("getStartParam:()=>telegramStartParam"), "Telegram launch data must be forwarded to the API for server verification");
  assert.ok(!source.includes("playerId:session.player?.id"), "raw Telegram IDs must not be used as referral tokens");
  assert.ok(!source.includes("playerId:user?.id"), "unsigned Telegram profile data must not supply the referral identity");
  assert.match(source,/button\.disabled=!referralLink;/);
  assert.doesNotMatch(source,/button\.disabled=true;referralLink=""/);
  const sessionReady=source.indexOf('const session=await serverGameClient.openSession()');
  const enableInvite=source.indexOf("button.disabled=false",sessionReady);
  assert.ok(sessionReady>=0&&enableInvite>sessionReady,"invite link must remain disabled until the inviter's authenticated server session exists");
  assert.ok(source.includes("shareReferralLink({"), "referral sharing must use the tested resilient Telegram/clipboard helper");
  assert.match(friends,/id="referralStatus" role="status" aria-live="polite"/);
  assert.ok(source.includes('status.textContent=localeController.t("friends.sharingLink")'), "sharing progress must update the accessible status");
  assert.ok(source.includes('status.textContent=message'), "share results must update the accessible status");
  assert.match(source,/function renderReferralRewards\(data\)/);
  const renderer=source.slice(source.indexOf("function renderReferralRewards(data)"),source.indexOf("async function loadReferralDesk()"));
  assert.match(renderer,/document\.createDocumentFragment\(\)/);
  assert.match(renderer,/node\.replaceChildren\(fragment\)/);
  assert.match(renderer,/name\.textContent=localeController\.t\("business\."\+reward\.id\+"\.name"\)/);
  assert.match(renderer,/localeController\.t\("friends\.milestone"/);
  assert.match(renderer,/localeController\.t\(unlocked\?"friends\.unlocked":"friends\.locked"\)/);
  assert.doesNotMatch(renderer,/reward\.name/);
  assert.match(source,/localeController\.t\("friends\.shareText"\)/);
  assert.doesNotMatch(renderer,/innerHTML/);
  assert.match(renderer,/countValue!==null&&countValue>=reward\.required/);
  assert.match(source,/partner_pavilion/);
  assert.match(source,/commerce_tower/);
  assert.match(source,/global_hub/);
  assert.match(source,/empire_headquarters/);
  assert.match(html,/@layer referral0929/);
});



test("Telegram gameplay adopts server state without overwriting a legacy local save", () => {
  assert.match(match[1], /server-game-client\.mjs\?v=0\.1\.7/);
  assert.match(source, /shouldAdoptServerState\(\{/);
  assert.match(source, /localServerRevision:readLocalServerRevision\(\)/);
  assert.match(source, /serverRevision:session\.revision/);
  assert.match(source, /serverRevisionStorageKey=storageKey\+"_server_revision"/);
  assert.match(source, /serverBootstrapPending=true/);
  assert.match(source, /serverGameMode=true/);
  assert.ok(source.includes('localeController.t("profile.saveCopy")'));
  assert.ok(source.includes('localeController.t("profile.saveModeAuto")'));
});

test("all state-changing gameplay systems use revision-aware server actions in Telegram mode", () => {
  for (const action of [
    '{type:"tap"}', '{type:"buy",id}', '{type:"upgrade",id}', '{type:"research",id}',
    '{type:"choose_doctrine",id}', '{type:"trade_resource",id,side,quantity}',
    '{type:"claim_daily"}', '{type:"claim_quest",id}', '{type:"claim_achievement",id}'
  ]) {
    assert.ok(source.includes(action), `missing server action mapping: ${action}`);
  }
  assert.match(source, /await serverGameClient\.performAction\(action\)/);
  assert.match(source, /serverGameClient\.openSession\(\)/);
  assert.match(source, /REVISION_CONFLICT/);
});


test("Leaders tab renders authenticated weekly and all-time TP from the server", () => {
  assert.match(match[1], /server-game-client\.mjs\?v=0\.1\.7/);
  assert.match(source, /serverGameClient\.getLeaderboard\("weekly"\)/);
  assert.match(source, /serverGameClient\.getLeaderboard\("all-time"\)/);
  assert.match(source, /Promise\.allSettled/);
  assert.match(source, /renderLeaderboardPeriod\("weekly"/);
  assert.match(source, /renderLeaderboardPeriod\("all-time"/);
  assert.match(source, /loadLeaderboard\(\)/);
  assert.match(source, /formatTp\(entry\.tp\)/);
  assert.match(source, /localeController\.t\("leaders\.yourRank"\)/);
});

test("Telegram profile display names strip bidi formatting controls before rendering", () => {
  assert.ok(source.includes('.replace(/[\\u061c\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069]/g,"")'));
  assert.ok(source.includes("playerName=String(u.first_name||localeController.t(\"common.defaultPlayerName\"))"));
  assert.ok(source.includes(".trim().slice(0,24)"));
});
test("leaderboard UI keeps TP separate from spendable game capital", () => {
  const ratingStart=html.indexOf('<section id="ratingScreen"');
  const ratingEnd=html.indexOf('</section>',ratingStart);
  const rating=html.slice(ratingStart,ratingEnd);
  assert.match(rating,/TP — очки рейтинга, а не игровые монеты/);
  assert.match(rating,/Очки нельзя потратить, передать или обменять на ◈/);
  assert.doesNotMatch(source,/addMoney\([^\n]*TP/);
});


test("Telegram server mode never accrues passive income against the local mirror", () => {
  const timerStart = source.indexOf("setInterval(()=>{", source.indexOf("let lastFullRenderAt"));
  const timerEnd = source.indexOf("},1000);", timerStart);
  const timer = source.slice(timerStart, timerEnd);
  assert.ok(timerStart >= 0 && timerEnd > timerStart, "main economy timer must exist");
  assert.match(timer, /if\(serverGameMode\)\{/);
  assert.match(timer, /if\(now-lastServerRefreshAt>=30000\)refreshAuthoritativeSnapshot\(\)/);
  const refreshStart=source.indexOf("const authoritativeSnapshotRefresh=createSnapshotRefreshCoordinator({");
  const refreshEnd=source.indexOf("function refreshAuthoritativeSnapshot(options)",refreshStart);
  const refresh=source.slice(refreshStart,refreshEnd);
  assert.match(refresh, /serverGameClient\.refreshSnapshot\(\)/);
  assert.doesNotMatch(timer, /serverGameClient\.openSession\(\)/);
  assert.match(refresh, /state=sanitizeState\(session\.state\)/);
  assert.ok(timer.indexOf("if(serverGameMode){") < timer.indexOf("calculatePassiveAccrual("), "server mode must exit before client-side accrual");
  assert.match(source, /lastServerRefreshAt=Date\.now\(\)/);
});


test("referral configuration loads in parallel and cannot delay the authenticated game session", () => {
  const configStart = source.indexOf("const configPromise=(async()=>");
  const sessionAt = source.indexOf("const session=await serverGameClient.openSession()", configStart);
  const configAwaitAt = source.indexOf("const config=await configPromise", sessionAt);
  const referralStatsAt = source.indexOf('fetchReferralJson(API_BASE+"/api/v1/referrals"', configAwaitAt);
  assert.ok(configStart >= 0 && sessionAt > configStart, "optional referral config must start before session opening");
  assert.ok(configAwaitAt > sessionAt, "the game session must open before waiting for optional referral config");
  assert.ok(referralStatsAt > configAwaitAt, "referral stats remain a separate post-session request");
  assert.match(source, /catch\(error\)\{return \{\};\}/);
  assert.doesNotMatch(source, /if\(!configResponse\.ok\)throw new Error\("config"\)/);
  assert.ok(match[1].includes("referral-fetch.mjs?v=0.1.0"));
  assert.match(referralFetchSource,/Promise\.race\(\[operation, timeout\]\)/);
  assert.match(referralFetchSource,/setTimeout\(/);
  assert.match(referralFetchSource,/controller\?\.abort\(\)/);
  assert.match(referralFetchSource,/await response\.json\(\)/);
  assert.match(referralFetchSource,/clearTimeout\(timeoutId\)/);
  assert.match(source,/fetchReferralJson\(API_BASE\+"\/api\/v1\/referral-config"/);
});


test("the Leaders tab refreshes after server actions without hammering leaderboard endpoints", () => {
  assert.match(source, /leaderboardDirty=false, leaderboardChangeVersion=0/);
  assert.match(source, /leaderboardDirty=true;leaderboardChangeVersion\+\+/);
  assert.match(source, /if\(activeTab===\"rating\"\)void loadLeaderboard\(\)/);
  assert.match(source, /if\(!force&&leaderboardDirty&&sinceLastLoad<10000\)return/);
  assert.match(source, /if\(!force&&!leaderboardDirty&&sinceLastLoad<30000\)return/);
  assert.match(source, /leaderboardChangeVersion===requestedVersion\)leaderboardDirty=false/);
  assert.match(source, /leaderboardDirty&&now-lastLeaderboardLoadAt>=10000&&!leaderboardRequestInFlight/);
});


test("malformed optional referral configuration cannot break launch or recovery timestamps", () => {
  assert.ok(source.includes("buildTelegramReferralLink({") && source.includes("startParam:tokenPayload?.startParam"));
  assert.equal((source.match(/authoritativeSnapshotRefresh\.reset\(\)/g)||[]).length, 3,
    "session open, action success, and conflict recovery reset stale polling backoff");
});


test("successful local writes mark a save as existing before a later server bootstrap", () => {
  const saveAt = source.indexOf("function save()");
  const persistAt = source.indexOf("saveStoredState(localStorage,storageKey,state)", saveAt);
  const markAt = source.indexOf("localSaveExists=true", persistAt);
  const catchAt = source.indexOf("catch(e)", persistAt);
  assert.ok(saveAt >= 0 && persistAt > saveAt && markAt > persistAt && markAt < catchAt,
    "only a successfully persisted local save should be protected from an empty server bootstrap");
});

test("a failed Telegram session bootstrap is retried without overlapping requests", () => {
  assert.match(source, /serverBootstrapInFlight=false, lastServerBootstrapAttemptAt=0/);
  assert.match(source, /if\(!button\|\|!status\|\|serverBootstrapInFlight\)return/);
  assert.match(source, /serverBootstrapInFlight=true;[\s\S]*?lastServerBootstrapAttemptAt=Date\.now\(\)/);
  assert.match(source, /finally\{\s*serverBootstrapInFlight=false;\s*\}/);
  const timerStart = source.indexOf("setInterval(()=>{", source.indexOf("let lastFullRenderAt"));
  const timerEnd = source.indexOf("},1000);", timerStart);
  const timer = source.slice(timerStart, timerEnd);
  assert.match(timer, /if\(tg\?\.initData&&!serverSessionReady&&!serverBootstrapInFlight&&now-lastServerBootstrapAttemptAt>=30000\)/);
  assert.match(timer, /void loadReferralDesk\(\)/);
});


test("server revision markers follow successful local mirrors and are cleared for backup replacement", () => {
  assert.match(source, /function readLocalServerRevision\(\)/);
  assert.match(source, /function persistLocalServerRevision\(revision\)/);
  assert.match(source, /Number\.isSafeInteger\(revision\)&&revision>=0/);
  const actionSave = source.indexOf("if(save())persistLocalServerRevision(response.revision)");
  const actionRender = source.indexOf("render();", actionSave);
  assert.ok(actionSave >= 0 && actionRender > actionSave, "revision marker follows a successful action snapshot write");
  assert.match(source, /if\(save\(\)\)persistLocalServerRevision\(session\.revision\)/);
  assert.match(source, /clearLocalServerRevision\(\);localSaveExists=true;state=fresh/);
});


test("periodic and resume snapshot failures use bounded exponential backoff", () => {
  assert.match(match[1], /snapshot-refresh\.mjs\?v=0\.1\.0/);
  assert.match(source, /createSnapshotRefreshCoordinator\(\{/);
  assert.match(source, /function refreshAuthoritativeSnapshot\(options\)\{return authoritativeSnapshotRefresh\.request\(options\);\}/);
  assert.doesNotMatch(source, /serverRefreshFailureCount|nextServerRefreshAt|serverRefreshForcePending/);
});


test("backup controls stay secondary and use simple player-facing wording", () => {
  assert.match(html, /<p class="backup-desc" id="backupDesc" data-i18n="profile.backupCopy">/);
  assert.ok(source.includes('localeController.t("profile.backupCopy")'));
  assert.match(source, /\$\("importSave"\)\.disabled=serverGameMode\|\|serverBootstrapPending/);
  assert.ok(source.includes('localeController.t("profile.saveTitle")'));
});

test("backup export writes the current state and includes an explicit format version", () => {
  const start = source.indexOf("function downloadBackup()");
  const end = source.indexOf("function restoreBackupText", start);
  assert.ok(start >= 0 && end > start, "backup export function must exist");
  const block = source.slice(start, end);
  assert.match(block, /const saved=save()/);
  assert.match(block, /format:BACKUP_FORMAT,schemaVersion:1,gameVersion:"0\.10\.0"/);
  assert.match(block, /state:state/);
  assert.match(block, /application\/json/);
  assert.match(block, /URL\.revokeObjectURL\(url\)/);
});

test("backup import validates size and format, and persists before replacing in-memory progress", () => {
  const start = source.indexOf("function restoreBackupText(rawText)");
  const end = source.indexOf("function addMoney", start);
  assert.ok(start >= 0 && end > start, "backup restore function must exist");
  const block = source.slice(start, end);
  assert.match(block, /rawText\.length>65536/);
  assert.match(block, /payload\.format!==BACKUP_FORMAT/);
  assert.match(block, /payload\.schemaVersion!==1/);
  assert.match(block, /!payload\.state\.businesses/);
  const persistAt = block.indexOf("saveStoredState(localStorage,storageKey,restored)");
  const replaceAt = block.indexOf("state=restored");
  assert.ok(persistAt >= 0 && replaceAt > persistAt,
    "the current in-memory state must only change after local persistence succeeds");
  assert.match(block, /if\(serverBootstrapPending\|\|serverGameMode\)/);
});


test("legacy save migration remains unavailable from the player interface", () => {
  assert.match(html, /id="migrateSave" hidden/);
  assert.match(source, /\$\("migrateSave"\)\.hidden=true/);
  assert.doesNotMatch(source, /\$\("migrateSave"\)\.hidden=!/);
  assert.match(source, /Local-save migration is intentionally unavailable in the player UI/);
  assert.match(source, /serverGameClient\.migrateLocalSave\(payload\)/);
  assert.match(html, /data\.eligible===false/);
});


test("profile keeps technical save controls out of the normal player flow", () => {
  const profileStart=html.indexOf('<section id="profileScreen"');
  const profileEnd=html.indexOf('</section>',profileStart);
  const profile=html.slice(profileStart,profileEnd);
  assert.match(profile,/Прогресс сохраняется автоматически/);
  assert.match(profile,/<details class="advanced-group profile-save-details">/);
  assert.match(profile,/<summary><span data-i18n="profile\.settings">Резервная копия и настройки<\/span><small data-i18n="profile\.settingsHint">Дополнительно<\/small><\/summary>/);
  assert.match(profile,/id="exportSave"/);
  assert.match(profile,/id="importSave"/);
  assert.match(profile,/id="resetButton"/);
  assert.doesNotMatch(source,/showToast\("Сохранения различаются/);
});


test("factory level progression enhances one complete illustration without detached duplicate structures", () => {
  assert.doesNotMatch(html, /class="factory-extension"|class="factory-stack"/);
  assert.match(source, /factory\.dataset\.factoryStage=lvl>=7\?"3":lvl>=3\?"2":"1"/);
  assert.match(html, /data-factory-stage="2"/);
  assert.match(html, /data-factory-stage="3"/);
  assert.match(html, /data-factory-stage="2"\] \.tap-mascot[\s\S]*?drop-shadow/);
  assert.match(html, /data-factory-stage="3"\] \.tap-mascot[\s\S]*?saturate\(1\.06\)/);
});


test("primary navigation follows Mine, Business, Tasks, Friends, Leaders and profile remains reachable", () => {
  const navStart = html.indexOf('<nav class="nav"');
  const navEnd = html.indexOf('</nav>', navStart);
  const nav = html.slice(navStart, navEnd);
  assert.deepEqual([...nav.matchAll(/data-tab="([^"]+)"/g)].map((item) => item[1]), ["home", "business", "tasks", "friends", "rating"]);
  assert.match(html, /<section id="friendsScreen" class="tab-screen" aria-labelledby="friendsScreenTitle">/);
  assert.match(html, /class="referral-desk" aria-labelledby="referralDeskTitle"/);
  assert.match(html, /id="profileShortcut"/);
  assert.match(source, /\$\("profileShortcut"\)\?\.addEventListener\("click",\(\)=>go\("profile"\)\)/);
  assert.match(match[1], /i18n\.mjs\?v=0\.1\.5/);
});


test("leaderboard and Listing Points history render all dynamic copy through the active locale", () => {
  assert.match(source, /localeController\.t\("leaders\.legacyNote"\)/);
  assert.match(source, /localeController\.t\("leaders\.weekPrefix"/);
  assert.match(source, /localeController\.t\("leaders\.allTimeSummary"\)/);
  assert.match(source, /localeController\.t\("points\.action\."\+key\)/);
  assert.match(source, /localeController\.t\("points\.category\."\+key\)/);
  assert.match(source, /localeController\.t\("points\.historyCount"/);
  assert.match(source, /toLocaleDateString\(localeController\.locale/);
  assert.match(source, /toLocaleString\(localeController\.locale/);
});


test("gameplay toasts and recommended next-step copy use the shared locale dictionary", () => {
  for (const key of [
    "toast.energyRecover", "toast.firstTap", "toast.buySuccess", "toast.upgradeSuccess", "toast.researchDone",
    "toast.questReward", "toast.achievementReward", "toast.dailyReward",
    "goal.openBusiness", "goal.bestInvestmentCopy", "goal.saveCapital",
    "goal.upgradeBusiness", "goal.saveUpgrade",
    "goal.empireGrowing", "goal.allUpgradesDone"
  ]) assert.ok(source.includes('localeController.t("'+key+'"'), "missing runtime translation: "+key);
  assert.ok(source.includes('localeController.t("business."+id+".name")'));
});


test("save, strategy and resource-market feedback use the shared locale controller", () => {
  for (const key of ["save.corrupt", "save.backupDownloaded", "save.resetConflict", "strategy.selected", "market.buy", "market.sell", "market.failed"]) {
    assert.ok(match[1].includes(`localeController.t("${key}"`) || match[1].includes(`localeController.t(side==="buy"?"market.buy":"market.sell"`), `missing locale lookup for ${key}`);
  }
  assert.ok(match[1].includes('localeController.t("save.confirmReset")'));
});


test("locale dictionary updates invalidate the cached module URL", () => {
  assert.match(match[1], /i18n\.mjs\?v=0\.1\.5/);
});


test("resource market, production chains and synergies render through the active locale", () => {
  assert.match(source, /localeController\.t\("market\.resource\."\+item\.id\)/);
  assert.match(source, /localeController\.t\("chain\."\+item\.id\+"\.name"\)/);
  assert.match(source, /localeController\.t\("chain\."\+item\.id\+"\.desc"\)/);
  assert.match(source, /localeController\.t\("synergy\."\+item\.id\+"\.name"\)/);
  assert.match(source, /localeController\.t\("synergy\."\+item\.id\+"\.desc"\)/);
  assert.match(source, /localeController\.t\("market\.stockPrice"/);
});


test("remaining player-facing runtime copy is resolved through the selected locale", () => {
  for (const key of [
    "common.defaultPlayerName", "save.status.enabled", "save.status.retry", "save.status.volatile", "save.status.ariaRetry", "save.status.ariaVolatile", "save.importConfirm",
    "business.max", "business.upgradeAria", "mine.citySummary", "mine.cityState.built",
    "mine.cityState.locked", "mine.cityState.available", "mine.cityCount.owned",
    "mine.districtAria", "mine.incomeUnit", "mine.levelPrefix", "mine.levelProgress",
    "mine.tapHint", "profile.levelLine", "profile.saveTitle", "profile.backupCopy",
    "save.importTitleDisabled", "save.resetTitleConflict", "goal.aria.buyBusiness",
    "research.levelAria", "strategy.confirm", "leaders.connectingProfile"
  ]) assert.ok(source.includes('"'+key+'"'), "missing runtime locale key: "+key);
  assert.doesNotMatch(source, /textContent="[^"]*[А-Яа-яЁё]/);
  assert.doesNotMatch(source, /setAttribute\("aria-label","[^"]*[А-Яа-яЁё]/);
});

test("Telegram BackButton is wired to the internal navigation history and is guarded for unsupported clients", () => {
  assert.ok(match[1].includes("./tab-history.mjs?v=0.1.0"));
  assert.ok(source.includes("const tabHistory=createTabHistory("));
  assert.ok(source.includes("function updateTelegramBackButton()"));
  assert.ok(source.includes("function handleTelegramBackButton()"));
  assert.ok(source.includes("tg?.BackButton?.onClick"));
  assert.ok(source.includes("go(previous,{recordHistory:false})"));
  assert.ok(source.includes("tabScrollPositions={home:0,business:0,tasks:0,friends:0,rating:0,profile:0}"));
});


test("resuming a visible Telegram WebView immediately reconciles the authoritative snapshot", () => {
  const refreshStart = source.indexOf("const authoritativeSnapshotRefresh=createSnapshotRefreshCoordinator({");
  const refreshEnd = source.indexOf("function refreshAuthoritativeSnapshot(options)", refreshStart);
  assert.ok(refreshStart >= 0 && refreshEnd > refreshStart, "testable authoritative refresh coordinator must be wired");
  const refresh = source.slice(refreshStart, refreshEnd);
  assert.match(match[1], /snapshot-refresh\.mjs\?v=0\.1\.0/);
  assert.match(refresh, /isReady:\(\)=>serverGameMode&&serverSessionReady/);
  assert.match(refresh, /refresh:\(\)=>serverGameClient\.refreshSnapshot\(\)/);
  assert.match(refresh, /state=sanitizeState\(session\.state\)/);
  assert.match(source, /function refreshAuthoritativeSnapshot\(options\)\{return authoritativeSnapshotRefresh\.request\(options\);\}/);
  const visibilityStart = source.indexOf('document.addEventListener("visibilitychange"');
  const visibilityEnd = source.indexOf('window.addEventListener("pagehide"', visibilityStart);
  const visibility = source.slice(visibilityStart, visibilityEnd);
  assert.match(visibility, /else\{[\s\S]*?refreshAuthoritativeSnapshot\(\{force:true\}\)/);
  assert.match(visibility, /window\.addEventListener\("pageshow",event=>\{\s*if\(event\.persisted\)\s*\{[\s\S]*?refreshAuthoritativeSnapshot\(\{force:true\}\)/);
  assert.match(source, /if\(now-lastServerRefreshAt>=30000\)refreshAuthoritativeSnapshot\(\)/);
});

test("the frontend uses the executable snapshot refresh coordinator", () => {
  assert.equal(typeof createSnapshotRefreshCoordinator, "function");
});


test("rapid factory taps reuse one bounded feedback pool and restart all effects with one layout read", () => {
  const start = source.indexOf("function playTapFeedback(");
  const end = source.indexOf("function tap()", start);
  assert.ok(start >= 0 && end > start, "the tap feedback function must remain present");
  const feedback = source.slice(start, end);
  assert.match(feedback, /if\(!tapFeedbackNodes\)/);
  assert.match(feedback, /tapFeedbackNodes\.effect\.textContent/);
  assert.match(feedback, /button\.classList\.remove\("is-hit","feedback-active"\)/);
  assert.equal((feedback.match(/offsetWidth/g) || []).length, 1, "all seven effects should restart after one layout read");
  assert.match(feedback, /button\.classList\.add\("is-hit","feedback-active"\)/);
  assert.doesNotMatch(feedback, /restartTapAnimation|setTimeout/);
  assert.match(feedback, /if\(!tapFeedbackNodes\)\{[\s\S]*document\.createElement/);
  assert.match(feedback, /animationend/);
  assert.match(html, /feedback-active \.tap-feedback\{animation:capital-rise/);
  assert.match(html, /feedback-active \.tap-spark\{animation:capital-spark/);
  const factoryAspectIndex = html.indexOf("aspect-ratio:15 / 16;");
  const finalFactoryRuleStart = html.lastIndexOf("#homeScreen .tap-button.mascot-button{", factoryAspectIndex);
  const finalFactoryRuleEnd = html.indexOf("}", factoryAspectIndex);
  const finalFactoryRule = html.slice(finalFactoryRuleStart, finalFactoryRuleEnd);
  assert.ok(finalFactoryRuleStart >= 0);
  assert.match(finalFactoryRule, /contain:layout;/);
  assert.doesNotMatch(finalFactoryRule, /contain:layout paint/);
});


test("server-authoritative factory taps animate and play sound before the API response", () => {
  const tapStart = source.indexOf("function tap(){");
  const tapEnd = source.indexOf("\n      function buy(", tapStart);
  assert.ok(tapStart >= 0 && tapEnd > tapStart, "tap handler must exist");
  const tapHandler = source.slice(tapStart, tapEnd);
  const serverBranchStart = tapHandler.indexOf('if(serverGameMode){');
  const serverBranchEnd = tapHandler.indexOf("return;}", serverBranchStart);
  const serverBranch = tapHandler.slice(serverBranchStart, serverBranchEnd);
  assert.ok(serverBranch.indexOf("playTapFeedback(null)") >= 0);
  assert.ok(serverBranch.indexOf('playActionSound("tap")') >= 0);
  assert.ok(serverBranch.indexOf("playTapFeedback(null)") < serverBranch.indexOf("applyServerAction("));
  assert.ok(serverBranch.indexOf('playActionSound("tap")') < serverBranch.indexOf("applyServerAction("));
  assert.doesNotMatch(serverBranch, /playTapFeedback\(reward\)/);
  assert.match(source, /if\(action\?\.type!=="tap"\)playActionSound\(action\?\.type\);/);
});


test("business screen contains only the business portfolio without research, warehouse, or advice panels", () => {
  const start = html.indexOf('id="businessScreen"');
  const end = html.indexOf('id="tasksScreen"', start);
  const business = html.slice(start, end);
  assert.match(business, /id="allBusinesses"/);
  assert.doesNotMatch(business, /Новые возможности|researchRegisterTitle|researchList|Складские запасы|resourceList|resourceMarketList|productionList|doctrineList|synergyList|business\.advice/);
});


test("business refresh does not invoke removed research, warehouse, market, chain or strategy renderers", () => {
  const renderStart = source.indexOf("function render(){");
  const renderEnd = source.indexOf("\n      }", renderStart);
  const renderBody = source.slice(renderStart, renderEnd);
  for (const name of ["renderResearch", "renderResourceInventory", "renderResourceMarket", "renderProductionChains", "renderDoctrines", "renderSynergies"]) {
    assert.doesNotMatch(renderBody, new RegExp(name + "\\("));
  }
  assert.match(renderBody, /renderBusiness\("allBusinesses"\)/);
  assert.match(renderBody, /renderQuests\(\)/);
});


test("profile upgrade statistic counts business upgrade tiers rather than hidden research", () => {
  assert.match(source, /\$\("profileResearch"\)\.textContent=catalog\.reduce\(\(sum,item\)=>sum\+upgradeLevel\(item\.id\),0\)\+" \/ "\+\(catalog\.length\*5\)/);
});


test("recommended next business excludes referral-gated enterprises until the referral requirement is met", () => {
  const goal = source.slice(source.indexOf("function renderGoal()"), source.indexOf("function openRecommendedBusiness()"));
  assert.match(goal,/rankInvestmentCandidates\(catalog/);
  assert.doesNotMatch(goal,/catalog\.find\(item=>level\(\)>=item\.unlock&&!owned\(item\.id\)\)/);
});

test("referral-gated business cards provide a working route to Friends instead of a disabled invite button", () => {
  const start = source.indexOf("function renderBusiness(containerId,limit)");
  const end = source.indexOf("function renderDistrictAtlas()", start);
  const render = source.slice(start, end);
  assert.match(render, /const purchaseButton=referralLocked&&!levelLocked/);
  assert.match(render, /data-open-friends/);
  assert.match(source, /const inviteBtn=e\.target\.closest\("\[data-open-friends\]"\);if\(inviteBtn\)\{go\("friends"\);return;\}/);
  assert.match(render, /const holdingStatus=levelLocked\?/);
});

test("server-authoritative research buttons do not use stale client balance or level gates", () => {
  const start = source.indexOf("function renderResearch()");
  const end = source.indexOf("function renderQuests()", start);
  assert.ok(start >= 0 && end > start, "research renderer must exist");
  const render = source.slice(start, end);
  assert.match(render, /locked=!serverGameMode&&level\(\)<item\.unlock/);
  assert.match(render, /afford=serverGameMode\|\|state\.coins>=price/);
  assert.match(render, /\(\(locked\|\|maxed\|\|!afford\)\?'disabled':''\)/);
});

test("business cards show total portfolio income and per-business income separately", () => {
  const start = source.indexOf("function renderBusiness(containerId,limit)");
  const end = source.indexOf("function renderDistrictAtlas()", start);
  const render = source.slice(start, end);
  assert.match(render, /fmtRate\(rate\*qty\*3600\)/);
  assert.match(render, /business\.portfolioPerSecond/);
  assert.match(render, /fmtRate\(rate\*3600\).*business\.perBusinessPerSecond/);
});


test("business income derivations share one portfolio context per render instead of recalculating it per card", () => {
  const start = source.indexOf("function renderBusiness(containerId,limit)");
  const end = source.indexOf("function renderDistrictAtlas()", start);
  const render = source.slice(start, end);
  assert.match(render, /const rateContext=createBusinessIncomeContext\(\)/);
  assert.match(render, /const portfolioIncome=catalog\.reduce/);
  assert.match(render, /effectiveRate\(item,rateContext\)/);
  assert.match(render, /details\.addEventListener\("toggle"/);
  assert.match(render, /investmentInsights\(item,portfolioIncome\)/);
  const initialRender = render.slice(0, render.indexOf('node.querySelectorAll("details.biz-insights")'));
  assert.doesNotMatch(initialRender, /investmentInsights\(/);
  assert.doesNotMatch(render, /effectiveRate\(item\)/);
});

test("business income and payback share the same rate context and hide upgrades that cannot be bought", () => {
  const context = source.slice(source.indexOf("function createBusinessIncomeContext"), source.indexOf("function ensureDaily()"));
  assert.match(source, /function incomePerSecond\(coverage\)\{const context=createBusinessIncomeContext/);
  assert.match(context, /function totalIncomeFor\(businesses,upgrades=state\.upgrades\)\{\s*const context=createBusinessIncomeContext/);
  assert.match(context, /upgradeAvailable=owned\(item\.id\)>0&&upgradeLevel\(item\.id\)<5/);
  assert.match(context, /upgrade=upgradeAvailable\?calculateInvestmentPayback/);
  assert.match(context, /formatPayback\(upgrade\?\.seconds,localeController\.locale\)/);
});

test("server reward claims suppress duplicate in-flight taps and release the guard after completion",()=>{
  assert.match(source,/const pendingServerRewardClaims=new Set\(\)/);
  assert.match(source,/function applyServerRewardClaim\(key,action,onSuccess\)\{\s*if\(pendingServerRewardClaims\.has\(key\)\)return false;\s*pendingServerRewardClaims\.add\(key\);\s*void applyServerAction\(action,onSuccess\)\.finally\(\(\)=>pendingServerRewardClaims\.delete\(key\)\);\s*return true;\s*\}/);
  assert.match(source,/applyServerRewardClaim\("quest:"\+id,\{type:"claim_quest",id\}/);
  assert.match(source,/applyServerRewardClaim\("achievement:"\+id,\{type:"claim_achievement",id\}/);
  assert.match(source,/applyServerRewardClaim\("daily",\{type:"claim_daily"\}/);
});

test("server-mode research action defers stale level and max-tier checks to the server", () => {
  const actionStart = source.indexOf("function buyResearch(id)");
  const actionEnd = source.indexOf("function nextDailyStreak()", actionStart);
  assert.ok(actionStart >= 0 && actionEnd > actionStart, "research action handler must exist");
  const action = source.slice(actionStart, actionEnd);
  assert.ok(action.includes("if(!serverGameMode&&level()<item.unlock)"));
  assert.ok(action.includes("if(!serverGameMode&&tier>=item.max)"));
  assert.ok(action.includes("if(!serverGameMode&&state.coins<price)"));
  const renderStart = source.indexOf("function renderResearch()");
  const renderEnd = source.indexOf("function renderQuests()", renderStart);
  const render = source.slice(renderStart, renderEnd);
  assert.ok(render.includes("maxed=!serverGameMode&&tier>=item.max"));
});

test("server-mode business upgrades defer ownership and max-tier validation to the authoritative API", () => {
  const actionStart = source.indexOf("function buyUpgrade(id)");
  const actionEnd = source.indexOf("function buyResearch(id)", actionStart);
  assert.ok(actionStart >= 0 && actionEnd > actionStart, "business upgrade handler must exist");
  const action = source.slice(actionStart, actionEnd);
  assert.ok(action.includes("if(!serverGameMode&&!owned(id))"));
  assert.ok(action.includes("if(!serverGameMode&&tier>=5)"));
  assert.ok(action.includes("if(!serverGameMode&&state.coins<price)"));
  assert.ok(action.includes('if(serverGameMode){void applyServerAction({type:"upgrade",id}'));
  const renderStart = source.indexOf("function renderBusiness(containerId,limit)");
  const renderEnd = source.indexOf("function renderDistrictAtlas()", renderStart);
  const render = source.slice(renderStart, renderEnd);
  assert.ok(render.includes("? tier>=5"));
});

test("network restoration forces an authoritative snapshot instead of waiting for the polling backoff", () => {
  assert.match(source, /window\.addEventListener\("online",\(\)=>refreshAuthoritativeSnapshot\(\{force:true\}\)\);/);
  assert.match(source, /const authoritativeSnapshotRefresh=createSnapshotRefreshCoordinator\(/);
  assert.match(source, /refresh:\(\)=>serverGameClient\.refreshSnapshot\(\)/);
});

test("referral desk retries on a later Friends-tab visit without reopening an established game session", () => {
  assert.ok(match[1].includes("referral-retry.mjs?v=0.1.0"));
  assert.match(source, /shouldRetryReferralDesk\(\{activeTab:tab,sessionReady:serverSessionReady,inFlight:serverBootstrapInFlight,lastAttemptAt:lastReferralDeskAttemptAt,now:Date\.now\(\)\}\)\)void loadReferralDesk\(\)/);
  assert.match(source, /if\(!serverSessionReady\)\{\s*const session=await serverGameClient\.openSession\(\)/);
  assert.match(source, /lastReferralDeskAttemptAt=Date\.now\(\)/);
});

test("a transient referral refresh failure preserves the previously generated invite link", () => {
  const start = source.indexOf("async function loadReferralDesk()");
  const end = source.indexOf('$("referralShare")?.addEventListener', start);
  const loader = source.slice(start, end);
  assert.match(loader, /button\.disabled=!referralLink;/);
  assert.doesNotMatch(loader, /referralLink="";/);
  assert.match(loader, /if\(candidateLink\)\{\s*referralLink=candidateLink;button\.disabled=false/);
  assert.match(loader, /localeController\.t\(referralLink\?"friends\.linkStatsUnavailable":"friends\.serverUnavailable"\)/);
});


test("claimed achievements are removed from the visible list and maxed businesses show no upgrade price", () => {
  assert.match(source, /achievements\(\)\.filter\(a=>!a\.claimed\)\.map\(a=>/);
  const start = source.indexOf("function renderBusiness(containerId,limit)");
  const end = source.indexOf("function renderDistrictAtlas()", start);
  const render = source.slice(start, end);
  assert.match(render, /\? tier>=5/);
  assert.doesNotMatch(render, /\? !serverGameMode&&tier>=5/);
});


test("business portfolio recommends the highest-return eligible purchase or upgrade with its real action and price", () => {
  const start = source.indexOf("function investmentRecommendationMarkup()");
  const end = source.indexOf("function renderBusiness(containerId,limit)", start);
  const recommendation = source.slice(start, end);
  assert.ok(start >= 0 && end > start, "investment recommendation helper must exist");
  assert.match(recommendation, /rankInvestmentCandidates\(catalog/);
  assert.match(recommendation, /purchaseCost:item=>cost\(item\),upgradeCost:item=>upgradeCost\(item\)/);
  assert.match(recommendation, /incomeFor:\(businesses,upgrades\)=>totalIncomeFor\(businesses,upgrades\)/);
  assert.match(recommendation, /best\.type==="upgrade"\?"data-upgrade=/);
  assert.match(recommendation, /best\.type==="upgrade"\?copy\.upgrade:copy\.buy/);
  assert.match(recommendation, /serverGameMode\|\|state\.coins>=best\.cost/);
  assert.match(source, /node\.innerHTML=recommendation\+arr\.map/);
});


test("recommended investment displays its already-per-hour income delta without multiplying it twice", () => {
  const start = source.indexOf("function investmentRecommendationMarkup()");
  const end = source.indexOf("function renderBusiness(containerId,limit)", start);
  const recommendation = source.slice(start, end);
  assert.match(recommendation, /fmtRate\(best\.gainPerHour\)/);
  assert.doesNotMatch(recommendation, /fmtRate\(best\.gainPerHour\*3600\)/);
});
