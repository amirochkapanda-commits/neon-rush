import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, passiveIncomePerSecond, businessRate, BUSINESS_CATALOG } from "../game.mjs";
import { productionChainMultiplier } from "../../tycoon-empire/production-chains.mjs";

test("server passive income applies the same business synergy rules", () => {
  const state = createInitialState(1_000);
  state.businesses.kiosk = 1;
  state.businesses.market = 1;
  const expected = (6 / 3600 + 8 / 3600) * 1.04;
  assert.ok(Math.abs(passiveIncomePerSecond(state) - expected) < 1e-10);
});

test("server synergy is not activated by duplicate ownership of one business type", () => {
  const state = createInitialState(1_000);
  state.businesses.kiosk = 500;
  const expected = 500 * 6 / 3600;
  assert.ok(Math.abs(passiveIncomePerSecond(state) - expected) < 1e-10);
});

test("server combines capped sector synergies with downstream production bonuses", () => {
  const state = createInitialState(1_000);
  Object.assign(state.businesses, {
    kiosk: 1, market: 1, restaurant: 1,
    workshop: 1, factory: 1,
    tech: 1, tower: 1, space: 1
  });
  const expected = BUSINESS_CATALOG.reduce((total, item) =>
    total + (state.businesses[item.id] || 0) * businessRate(state, item), 0);
  assert.ok(Math.abs(passiveIncomePerSecond(state) - expected) < 1e-7);
  assert.ok(Math.abs(businessRate(state, BUSINESS_CATALOG.find(item => item.id === "kiosk")) - (6 / 3600) * 1.22) < 1e-10);
  for (const id of ["restaurant", "factory", "tower", "space"]) {
    const item = BUSINESS_CATALOG.find(entry => entry.id === id);
    assert.ok(businessRate(state, item) > (item.incomePerHour / 3600) * 1.22);
    assert.ok(businessRate(state, item) <= (item.incomePerHour / 3600) * 1.22 * productionChainMultiplier(state.businesses, id) + 1e-10);
  }
});

test("server passive income applies the referral-network bonus without changing referral gates", () => {
  const state = createInitialState(1_000);
  state.businesses.kiosk = 1;
  state.businesses.partner_pavilion = 1;
  state.businesses.logistics_center = 1;
  const expected = (6 / 3600 + 9 / 3600 + 32 / 3600) * 1.0075;
  assert.ok(Math.abs(passiveIncomePerSecond(state) - expected) < 1e-10);
});

