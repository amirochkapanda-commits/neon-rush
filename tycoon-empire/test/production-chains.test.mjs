import test from "node:test";
import assert from "node:assert/strict";
import {
  PRODUCTION_CHAINS, calculateProductionChains, productionChainMultiplier
} from "../production-chains.mjs";

test("production networks activate only when both supplier and recipient exist", () => {
  const result = calculateProductionChains({ market: 1, restaurant: 1, workshop: 1 });
  assert.equal(result.items.find(item => item.id === "food").active, true);
  assert.equal(result.items.find(item => item.id === "manufacturing").active, false);
  assert.equal(result.activeCount, 1);
});

test("each network boosts only its receiving business", () => {
  const businesses = { market: 1, restaurant: 1, workshop: 1, factory: 1, tech: 1, tower: 1, space: 1 };
  assert.ok(Math.abs(productionChainMultiplier(businesses, "restaurant") - 1.12) < 1e-12);
  assert.ok(Math.abs(productionChainMultiplier(businesses, "factory") - 1.15) < 1e-12);
  assert.ok(Math.abs(productionChainMultiplier(businesses, "tower") - 1.14) < 1e-12);
  assert.ok(Math.abs(productionChainMultiplier(businesses, "space") - 1.18) < 1e-12);
  assert.equal(productionChainMultiplier(businesses, "market"), 1);
});

test("separate production networks boost only their direct recipient", () => {
  const businesses = { workshop: 1, factory: 1, space: 1 };
  assert.ok(Math.abs(productionChainMultiplier(businesses, "space") - 1.18) < 1e-12);
  assert.equal(calculateProductionChains(businesses).activeCount, 2);
});

test("invalid or fractional ownership cannot activate a production chain", () => {
  assert.equal(calculateProductionChains({ market: "1", restaurant: 1 }).activeCount, 0);
  assert.equal(calculateProductionChains({ market: 1, restaurant: 0.5 }).activeCount, 0);
  assert.equal(calculateProductionChains(null).activeCount, 0);
  assert.equal(PRODUCTION_CHAINS.length, 4);
});

test("supplier capacity scales with owned supplier count and target demand", () => {
  const partial = calculateProductionChains({ market: 1, restaurant: 5 });
  const food = partial.items.find(item => item.id === "food");
  assert.equal(food.capacity, 3);
  assert.equal(food.supplied, 3);
  assert.equal(food.coverage, 0.6);
  assert.ok(Math.abs(food.effectiveBonusPercent - 7.2) < 1e-12);
  assert.ok(Math.abs(productionChainMultiplier({ market: 1, restaurant: 5 }, "restaurant") - 1.072) < 1e-12);
  assert.ok(Math.abs(productionChainMultiplier({ market: 2, restaurant: 5 }, "restaurant") - 1.12) < 1e-12);
});

test("increasing downstream demand dilutes capacity without removing the network", () => {
  const result = calculateProductionChains({ tech: 1, tower: 4 });
  const network = result.items.find(item => item.id === "smart-city");
  assert.equal(network.active, true);
  assert.equal(network.supplied, 2);
  assert.equal(network.coverage, 0.5);
  assert.ok(Math.abs(network.effectiveBonusPercent - 7) < 1e-12);
});


test("logistics research expands supplier capacity and restores full coverage", () => {
  const businesses = { market: 1, restaurant: 4 };
  const base = calculateProductionChains(businesses).items.find(item => item.id === "food");
  const researched = calculateProductionChains(businesses, { logistics: 1 }).items.find(item => item.id === "food");
  const maxed = calculateProductionChains(businesses, { logistics: 3 }).items.find(item => item.id === "food");
  assert.equal(base.capacity, 3);
  assert.equal(base.supplied, 3);
  assert.equal(researched.capacity, 4);
  assert.equal(researched.supplied, 4);
  assert.equal(researched.coverage, 1);
  assert.equal(maxed.capacity, 6);
  assert.equal(productionChainMultiplier(businesses, "restaurant", { logistics: 1 }), 1.12);
});

test("invalid logistics levels cannot inflate supplier capacity", () => {
  const businesses = { market: 1, restaurant: 4 };
  for (const logistics of [4, -1, 1.5, "3", NaN]) {
    const item = calculateProductionChains(businesses, { logistics }).items.find(entry => entry.id === "food");
    assert.equal(item.capacity, 3);
  }
});
