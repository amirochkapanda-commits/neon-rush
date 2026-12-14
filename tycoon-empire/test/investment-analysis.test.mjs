import test from "node:test";
import assert from "node:assert/strict";
import { calculateInvestmentPayback, formatPayback } from "../investment-analysis.mjs";

test("payback uses the marginal income increase rather than total income", () => {
  const result = calculateInvestmentPayback(600, 100, 120);
  assert.equal(result.gainPerSecond, 20);
  assert.equal(result.seconds, 30);
});

test("payback safely handles zero gain and invalid inputs", () => {
  assert.deepEqual(calculateInvestmentPayback(100, 10, 10), { seconds: null, gainPerSecond: 0 });
  assert.equal(calculateInvestmentPayback(100, 10, 9).seconds, null);
  assert.equal(calculateInvestmentPayback(NaN, 10, 20).seconds, null);
});

test("payback formatter uses readable time units", () => {
  assert.equal(formatPayback(null), "—");
  assert.equal(formatPayback(30), "< 1 мин");
  assert.equal(formatPayback(61), "2 мин");
  assert.equal(formatPayback(7200), "2.0 ч");
  assert.equal(formatPayback(172800), "2.0 дн");
  assert.equal(formatPayback(60 * 86400), "2.0 мес");
});
