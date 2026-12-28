import test from "node:test";
import assert from "node:assert/strict";
import { BUSINESS_CATALOG, RESEARCH_CATALOG } from "../game-catalog.mjs";
import { BUSINESS_COST_GROWTH, BUSINESS_UNLOCK_COST_GROWTH, boundedGameCost, businessCost, businessUpgradeCost, researchCost } from "../business-economy.mjs";
import { BUSINESS_CATALOG as SERVER_BUSINESSES, RESEARCH_CATALOG as SERVER_RESEARCH } from "../../tycoon-api/game.mjs";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("frontend and authoritative API use the exact same business and research catalog objects", () => {
  assert.strictEqual(SERVER_BUSINESSES, BUSINESS_CATALOG);
  assert.strictEqual(SERVER_RESEARCH, RESEARCH_CATALOG);
  assert.match(html, /business-economy\.mjs\?v=0\.1\.4/);
  assert.match(html, /import \{ BUSINESS_CATALOG, RESEARCH_CATALOG \} from "\.\/game-catalog\\.mjs\\?v=0\\.1\\.1"/);
  assert.doesNotMatch(html, /const catalog = \[/);
  assert.doesNotMatch(html, /const researchCatalog = \[/);
});

test("shared catalogs have unique stable IDs and complete progression metadata", () => {
  for (const [label, items] of [["business", BUSINESS_CATALOG], ["research", RESEARCH_CATALOG]]) {
    assert.equal(new Set(items.map(item => item.id)).size, items.length, label + " IDs must be unique");
    for (const item of items) {
      assert.ok(item.id && Number.isFinite(item.base) && item.base > 0, label + " must have a positive base price");
      assert.ok(Number.isSafeInteger(item.unlock) && item.unlock >= 1, label + " must have a valid unlock level");
      assert.ok(item.name && item.icon && item.desc, label + " must contain its display metadata");
      assert.ok(Object.isFrozen(item), label + " entries must be immutable");
    }
  }
  assert.deepEqual(BUSINESS_CATALOG.filter(item => item.referralRequired).map(item => item.referralRequired), [1, 2, 3, 5, 10]);
  assert.ok(RESEARCH_CATALOG.every(item => Number.isSafeInteger(item.max) && item.max > 0));
});

test("business, upgrade and research prices share one bounded server/client formula", () => {
  const kiosk = BUSINESS_CATALOG.find(item => item.id === "kiosk");
  const automation = RESEARCH_CATALOG.find(item => item.id === "automation");
  assert.equal(businessCost({ businesses: { kiosk: 0 } }, kiosk), 25);
  assert.equal(businessCost({ businesses: { workshop: 0 } }, BUSINESS_CATALOG.find(item => item.id === "workshop")), 1248);
  assert.equal(businessCost({ businesses: { space: 0 } }, BUSINESS_CATALOG.find(item => item.id === "space")), 1_069_604_912);
  assert.equal(businessUpgradeCost({ businesses: { space: 1 }, upgrades: { space: 0 } }, BUSINESS_CATALOG.find(item => item.id === "space")), 1_443_966_631);
  assert.equal(BUSINESS_COST_GROWTH, 1.75);
  assert.equal(BUSINESS_UNLOCK_COST_GROWTH, 1.6);
  assert.equal(businessCost({ businesses: { kiosk: 1 } }, kiosk), 44);
  assert.equal(businessUpgradeCost({ businesses: { kiosk: 1 }, upgrades: { kiosk: 0 } }, kiosk), 34);
  assert.equal(businessUpgradeCost({ businesses: { kiosk: 1 }, upgrades: { kiosk: 1 } }, kiosk), 70);
  assert.equal(researchCost({ research: { automation: 0 } }, automation), 500);
  assert.equal(researchCost({ research: { automation: 1 } }, automation), 1200);
  assert.equal(boundedGameCost(Number.MAX_SAFE_INTEGER + 1), Number.MAX_SAFE_INTEGER);
  assert.equal(businessCost({ businesses: { kiosk: Number.MAX_SAFE_INTEGER } }, kiosk), Number.MAX_SAFE_INTEGER);
  assert.equal(businessUpgradeCost({ businesses: { kiosk: Number.MAX_SAFE_INTEGER }, upgrades: { kiosk: 5 } }, kiosk), Number.MAX_SAFE_INTEGER);
  assert.equal(researchCost({ research: { automation: 3 } }, automation), 6912);
});

test("shared catalogs do not expose mutable progression metadata", () => {
  assert.throws(() => { BUSINESS_CATALOG[0].base = 1; }, TypeError);
  assert.throws(() => { RESEARCH_CATALOG[0].max = 99; }, TypeError);
});
