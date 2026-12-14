import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, passiveIncomePerSecond, BUSINESS_CATALOG, businessRate } from "../game.mjs";

test("server passive income applies supplier networks to downstream businesses", () => {
  const now = Date.parse("2026-12-14T12:00:00.000Z");
  const item = BUSINESS_CATALOG.find(entry => entry.id === "restaurant");
  const withoutSupplier = { ...createInitialState(now), lifetime: 10000, businesses: { restaurant: 1 } };
  const withSupplier = { ...withoutSupplier, businesses: { market: 1, restaurant: 1 } };
  assert.ok(Math.abs(businessRate(withSupplier, item) / businessRate(withoutSupplier, item) - 1.1648) < 1e-10);
  assert.ok(passiveIncomePerSecond(withSupplier) > passiveIncomePerSecond(withoutSupplier));
});

test("server scales network bonus to supplier capacity", () => {
  const now = Date.parse("2026-12-14T12:00:00.000Z");
  const item = BUSINESS_CATALOG.find(entry => entry.id === "restaurant");
  const base = { ...createInitialState(now), lifetime: 10000, businesses: { restaurant: 5 } };
  const supplied = { ...base, businesses: { market: 1, restaurant: 5 } };
  assert.ok(Math.abs(businessRate(supplied, item) / businessRate(base, item) - 1.072) < 1e-10);
});
