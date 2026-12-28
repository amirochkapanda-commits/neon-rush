import test from "node:test";
import assert from "node:assert/strict";
import { BUSINESS_CATALOG, RESEARCH_CATALOG } from "../game-catalog.mjs";
import { BUSINESS_COST_GROWTH, BUSINESS_UNLOCK_COST_GROWTH, boundedGameCost, businessCost, businessUpgradeCost, researchCost } from "../business-economy.mjs";
import { BUSINESS_CATALOG as SERVER_BUSINESSES, RESEARCH_CATALOG as SERVER_RESEARCH } from "../../tycoon-api/game.mjs";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("frontend and authoritative API use the same compact business and research catalogs", () => {
  assert.strictEqual(SERVER_BUSINESSES, BUSINESS_CATALOG);
  assert.strictEqual(SERVER_RESEARCH, RESEARCH_CATALOG);
  assert.match(html, /business-economy\.mjs\?v=0\.2\.0/);
  assert.ok(html.includes("./game-catalog.mjs?v=0.1.2"));
  assert.doesNotMatch(html, /const catalog = \[/);
  assert.doesNotMatch(html, /const researchCatalog = \[/);
});

test("catalog prices and hourly income stay in a compact, consistent range", () => {
  for (const item of BUSINESS_CATALOG) {
    assert.ok(Number.isSafeInteger(item.base) && item.base > 0);
    assert.ok(Number.isFinite(item.incomePerHour) && item.incomePerHour > 0);
    assert.equal("rate" in item, false);
  }
  assert.equal(BUSINESS_CATALOG.find(item => item.id === "kiosk").base, 20);
  assert.equal(BUSINESS_CATALOG.find(item => item.id === "space").base, 220_000);
  assert.deepEqual(BUSINESS_CATALOG.filter(item => item.referralRequired).map(item => item.referralRequired), [1, 2, 3, 5, 10]);
});

test("copy prices grow gradually and an early upgrade becomes better than a fourth kiosk", () => {
  const kiosk = BUSINESS_CATALOG.find(item => item.id === "kiosk");
  const market = BUSINESS_CATALOG.find(item => item.id === "market");
  assert.equal(BUSINESS_COST_GROWTH, 1.55);
  assert.equal(BUSINESS_UNLOCK_COST_GROWTH, 1);
  assert.equal(businessCost({ businesses: { kiosk: 0 } }, kiosk), 20);
  assert.equal(businessCost({ businesses: { kiosk: 1 } }, kiosk), 31);
  assert.equal(businessCost({ businesses: { kiosk: 2 } }, kiosk), 49);
  assert.equal(businessCost({ businesses: { kiosk: 3 } }, kiosk), 75);
  assert.equal(businessUpgradeCost({ businesses: { kiosk: 3 }, upgrades: { kiosk: 0 } }, kiosk), 47);
  assert.ok(47 / (3 * 6 * 0.35) < 75 / 8,
    "three kiosks' first upgrade should pay back before the next unlocked market purchase");
  assert.equal(businessCost({ businesses: {} }, market), 75);
});

test("upgrade and research prices use the same bounded server/client formulas", () => {
  const kiosk = BUSINESS_CATALOG.find(item => item.id === "kiosk");
  const space = BUSINESS_CATALOG.find(item => item.id === "space");
  const automation = RESEARCH_CATALOG.find(item => item.id === "automation");
  assert.equal(businessUpgradeCost({ businesses: { kiosk: 1 }, upgrades: { kiosk: 0 } }, kiosk), 33);
  assert.equal(businessUpgradeCost({ businesses: { kiosk: 1 }, upgrades: { kiosk: 1 } }, kiosk), 66);
  assert.equal(businessUpgradeCost({ businesses: { space: 1 }, upgrades: { space: 0 } }, space), 363_000);
  assert.equal(researchCost({ research: { automation: 0 } }, automation), 180);
  assert.equal(researchCost({ research: { automation: 1 } }, automation), 360);
  assert.equal(researchCost({ research: { automation: 3 } }, automation), 1_440);
  assert.equal(boundedGameCost(Number.MAX_SAFE_INTEGER + 1), Number.MAX_SAFE_INTEGER);
  assert.equal(businessCost({ businesses: { kiosk: Number.MAX_SAFE_INTEGER } }, kiosk), Number.MAX_SAFE_INTEGER);
  assert.equal(businessUpgradeCost({ businesses: { kiosk: Number.MAX_SAFE_INTEGER }, upgrades: { kiosk: 5 } }, kiosk), Number.MAX_SAFE_INTEGER);
});

test("shared catalogs do not expose mutable progression metadata", () => {
  assert.throws(() => { BUSINESS_CATALOG[0].base = 1; }, TypeError);
  assert.throws(() => { RESEARCH_CATALOG[0].max = 99; }, TypeError);
});
