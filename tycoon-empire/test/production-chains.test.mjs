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

test("linked production chains compound only on the downstream space business", () => {
  const businesses = { workshop: 1, factory: 1, space: 1 };
  assert.ok(Math.abs(productionChainMultiplier(businesses, "space") - 1.15 * 1.18) < 1e-12);
  assert.equal(calculateProductionChains(businesses).activeCount, 2);
});

test("invalid or fractional ownership cannot activate a production chain", () => {
  assert.equal(calculateProductionChains({ market: "1", restaurant: 1 }).activeCount, 0);
  assert.equal(calculateProductionChains({ market: 1, restaurant: 0.5 }).activeCount, 0);
  assert.equal(calculateProductionChains(null).activeCount, 0);
  assert.equal(PRODUCTION_CHAINS.length, 4);
});
