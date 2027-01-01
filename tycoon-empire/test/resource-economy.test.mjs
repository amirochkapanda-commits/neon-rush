import test from "node:test";
import assert from "node:assert/strict";
import { calculateResourceCoverage, resourceAdjustedChainMultiplier, sanitizeResources, simulateResourceEconomy, warehouseCapacity } from "../resource-economy.mjs";

test("legacy and malformed inventories sanitize to safe resource balances", () => {
  assert.deepEqual(sanitizeResources(null), { food:0, components:0, data:0, alloys:0 });
  assert.deepEqual(sanitizeResources({ food:Infinity, components:-5, data:25.5, unknown:999 }), { food:0, components:0, data:25.5, alloys:0 });
});

test("supplier production sustains a fully supplied restaurant network", () => {
  const result = simulateResourceEconomy({ food:0 }, { market:1, restaurant:3 }, {}, 60*60*1000);
  assert.equal(result.coverage.food, 1);
  assert.equal(result.resources.food, 0);
});

test("undersupplied businesses consume reserves and reduce chain bonus", () => {
  const businesses = { market:1, restaurant:5 };
  const result = simulateResourceEconomy({ food:0 }, businesses, {}, 60*60*1000);
  assert.ok(result.coverage.food < 1);
  assert.equal(result.resources.food, 0);
  assert.equal(resourceAdjustedChainMultiplier(1.12,result.coverage.food,0.6),1.072);
  assert.equal(resourceAdjustedChainMultiplier(1.12,1,0.6),1.072);
});

test("logistics and business portfolio expand warehouse capacity", () => {
  assert.equal(warehouseCapacity({},{}),500);
  assert.equal(warehouseCapacity({market:2},{logistics:2}),1100);
});

test("legacy over-capacity stock is grandfathered without allowing new production growth", () => {
  const result=simulateResourceEconomy({food:1000000},{market:1},{},60*60*1000);
  assert.equal(result.resources.food,1000000);
  assert.equal(Object.values(result.resources).reduce((sum,value)=>sum+value,0),1000000);
  assert.equal(calculateResourceCoverage({food:0},{market:1}).food,1);
});


test("resource simulation enforces one shared warehouse limit across resource types", () => {
  const result = simulateResourceEconomy(
    { food: 400, components: 100, data: 0, alloys: 0 },
    { market: 1, workshop: 1, tech: 1, factory: 1 },
    {},
    60 * 60 * 1000
  );
  const total = Object.values(result.resources).reduce((sum, value) => sum + value, 0);
  assert.ok(total <= result.capacity + 1e-9);
});

test("legacy over-capacity stock is preserved and new production cannot increase its total", () => {
  const legacy = { food: 400, components: 400, data: 0, alloys: 0 };
  const noElapsed = simulateResourceEconomy(legacy, {}, {}, 0);
  assert.deepEqual(noElapsed.resources, legacy);

  const result = simulateResourceEconomy(
    legacy,
    { market: 1, workshop: 1, tech: 1, factory: 1 },
    {},
    60 * 60 * 1000
  );
  const total = Object.values(result.resources).reduce((sum, value) => sum + value, 0);
  assert.ok(total <= 800 + 1e-9);
});

test("resource simulation enforces the same five-hour maximum as passive income", () => {
  const elapsed = 8 * 60 * 60 * 1000;
  const result = simulateResourceEconomy({ food:0 }, { market:1 }, {}, elapsed);
  assert.equal(result.elapsedMs, 5 * 60 * 60 * 1000);
  assert.equal(result.resources.food, 150);
});
