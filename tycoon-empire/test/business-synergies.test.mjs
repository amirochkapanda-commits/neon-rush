import test from "node:test";
import assert from "node:assert/strict";
import { BUSINESS_SYNERGIES, calculateBusinessSynergies } from "../business-synergies.mjs";

test("no synergy is awarded before two distinct businesses in a sector are owned", () => {
  const result = calculateBusinessSynergies({ kiosk: 100, workshop: 1, tech: 1 });
  assert.equal(result.totalBonusPercent, 0);
  assert.equal(result.multiplier, 1);
  assert.ok(result.items.every(item => !item.active));
});

test("commerce synergy scales by distinct business types, not duplicate quantity", () => {
  const one = calculateBusinessSynergies({ kiosk: 1, market: 1 });
  const many = calculateBusinessSynergies({ kiosk: 1000, market: 1 });
  assert.equal(one.items.find(item => item.id === "commerce").bonusPercent, 4);
  assert.equal(many.items.find(item => item.id === "commerce").bonusPercent, 4);
});

test("all sector bonuses combine and respect each sector cap", () => {
  const result = calculateBusinessSynergies({
    kiosk: 1, market: 1, restaurant: 1,
    workshop: 1, factory: 1,
    tech: 1, tower: 1, space: 1
  });
  assert.equal(result.items.find(item => item.id === "commerce").bonusPercent, 8);
  assert.equal(result.items.find(item => item.id === "production").bonusPercent, 6);
  assert.equal(result.items.find(item => item.id === "innovation").bonusPercent, 8);
  assert.equal(result.totalBonusPercent, 22);
  assert.equal(result.multiplier, 1.22);
});

test("invalid and inherited-looking values cannot activate a synergy", () => {
  const result = calculateBusinessSynergies({ kiosk: -1, market: "NaN", restaurant: 1 });
  assert.equal(result.items.find(item => item.id === "commerce").bonusPercent, 0);
  assert.equal(BUSINESS_SYNERGIES.length, 3);
});
