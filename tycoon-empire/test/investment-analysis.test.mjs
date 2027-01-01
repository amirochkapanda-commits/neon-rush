import test from "node:test";
import assert from "node:assert/strict";
import { calculateInvestmentPayback, formatPayback } from "../investment-analysis.mjs";

test("payback uses the marginal income increase rather than total income", () => {
  const result = calculateInvestmentPayback(600, 100, 120);
  assert.equal(result.gainPerSecond, 20);
  assert.equal(result.seconds, 144);
  assert.equal(calculateInvestmentPayback(600, 100, 120, 24).seconds, 30);
});

test("payback safely handles zero gain and invalid inputs", () => {
  assert.deepEqual(calculateInvestmentPayback(100, 10, 10), { seconds: null, gainPerSecond: 0 });
  assert.equal(calculateInvestmentPayback(100, 10, 9).seconds, null);
  assert.equal(calculateInvestmentPayback(NaN, 10, 20).seconds, null);
  assert.equal(calculateInvestmentPayback(100, 10, 20, 0).seconds, null);
  assert.equal(calculateInvestmentPayback(100, 10, 20, 25).seconds, null);
});

test("payback formatter uses readable Russian time units", () => {
  assert.equal(formatPayback(null), "—");
  assert.equal(formatPayback(30), "< 1 мин");
  assert.equal(formatPayback(61), "2 мин");
  assert.equal(formatPayback(7200), "2.0 ч");
  assert.equal(formatPayback(172800), "2.0 дн");
  assert.equal(formatPayback(60 * 86400), "2.0 мес");
});

test("payback formatter uses English time units when English is selected", () => {
  assert.equal(formatPayback(null, "en"), "—");
  assert.equal(formatPayback(30, "en"), "< 1 min");
  assert.equal(formatPayback(61, "en"), "2 min");
  assert.equal(formatPayback(7200, "en"), "2.0 hr");
  assert.equal(formatPayback(172800, "en"), "2.0 days");
  assert.equal(formatPayback(60 * 86400, "en"), "2.0 mo");
});

test("unknown locales safely fall back to Russian payback labels", () => {
  assert.equal(formatPayback(61, "de"), "2 мин");
});
