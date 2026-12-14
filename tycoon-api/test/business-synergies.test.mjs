import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, passiveIncomePerSecond } from "../game.mjs";

test("server passive income applies the same business synergy rules", () => {
  const state = createInitialState(1_000);
  state.businesses.kiosk = 1;
  state.businesses.market = 1;
  const expected = (0.35 + 1.5) * 1.04;
  assert.ok(Math.abs(passiveIncomePerSecond(state) - expected) < 1e-10);
});

test("server synergy is not activated by duplicate ownership of one business type", () => {
  const state = createInitialState(1_000);
  state.businesses.kiosk = 500;
  const expected = 500 * 0.35;
  assert.ok(Math.abs(passiveIncomePerSecond(state) - expected) < 1e-10);
});

test("server combines sector bonuses with a hard maximum of 22 percent", () => {
  const state = createInitialState(1_000);
  Object.assign(state.businesses, {
    kiosk: 1, market: 1, restaurant: 1,
    workshop: 1, factory: 1,
    tech: 1, tower: 1, space: 1
  });
  const base = 0.35 + 1.5 + 8 + 39 + 220 + 1250 + 6900 + 42000;
  assert.ok(Math.abs(passiveIncomePerSecond(state) - base * 1.22) < 1e-7);
});
