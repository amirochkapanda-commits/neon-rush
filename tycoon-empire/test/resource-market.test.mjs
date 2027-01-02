import test from "node:test";
import assert from "node:assert/strict";
import { calculateResourceTrade, getResourceMarketQuote } from "../resource-market.mjs";

const day = Date.parse("2026-12-14T12:00:00.000Z");
test("market quotes are deterministic within a UTC day and vary across days",()=>{
  assert.deepEqual(getResourceMarketQuote("food",day),getResourceMarketQuote("food",day+3600000));
  assert.notEqual(getResourceMarketQuote("food",day).variation,getResourceMarketQuote("food",day+86400000).variation);
  assert.ok(getResourceMarketQuote("alloys",day).buyPrice>getResourceMarketQuote("food",day).buyPrice);
});
test("buying resources charges capital and respects warehouse capacity",()=>{
  const result=calculateResourceTrade({resources:{},businesses:{},research:{},coins:1000,id:"food",side:"buy",quantity:10,timestamp:day});
  assert.equal(result.ok,true);
  assert.equal(result.resources.food,10);
  assert.equal(result.coinDelta,-result.total);
  const full=calculateResourceTrade({resources:{food:495},businesses:{},research:{},coins:10000,id:"food",side:"buy",quantity:10,timestamp:day});
  assert.equal(full.reason,"WAREHOUSE_FULL");
});
test("warehouse capacity is shared across all resource types", () => {
  const full = calculateResourceTrade({
    resources: { food: 300, components: 200 }, businesses: {}, research: {},
    coins: 10000, id: "data", side: "buy", quantity: 1, timestamp: day
  });
  assert.equal(full.ok, false);
  assert.equal(full.reason, "WAREHOUSE_FULL");
  assert.equal(full.capacity, 500);
  assert.equal(full.stock, 500);
  assert.equal(full.resourceStock, 0);

  const available = calculateResourceTrade({
    resources: { food: 300, components: 199 }, businesses: {}, research: {},
    coins: 10000, id: "data", side: "buy", quantity: 1, timestamp: day
  });
  assert.equal(available.ok, true);
  assert.equal(Object.values(available.resources).reduce((sum, value) => sum + value, 0), 500);
});

test("selling resources pays a spread-adjusted price and rejects overselling",()=>{
  const quote=getResourceMarketQuote("components",day);
  const result=calculateResourceTrade({resources:{components:25},businesses:{},research:{},coins:0,id:"components",side:"sell",quantity:10,timestamp:day});
  assert.equal(result.ok,true);
  assert.equal(result.resources.components,15);
  assert.equal(result.total,quote.sellPrice*10);
  assert.equal(result.coinDelta,result.total);
  const invalid=calculateResourceTrade({resources:{components:2},businesses:{},research:{},coins:0,id:"components",side:"sell",quantity:10,timestamp:day});
  assert.equal(invalid.reason,"INSUFFICIENT_STOCK");
});
test("market rejects invalid side, quantity, resource and insufficient funds",()=>{
  const input={resources:{},businesses:{},research:{},coins:0,id:"food",side:"buy",quantity:1,timestamp:day};
  assert.equal(calculateResourceTrade({...input,side:"gift"}).reason,"INVALID_SIDE");
  assert.equal(calculateResourceTrade({...input,quantity:0}).reason,"INVALID_QUANTITY");
  assert.equal(calculateResourceTrade({...input,id:"unknown"}).reason,"UNKNOWN_RESOURCE");
  assert.equal(calculateResourceTrade(input).reason,"INSUFFICIENT_FUNDS");
});

test("selling resources is rejected before inventory changes when the coin balance would overflow",()=>{
  const quote=getResourceMarketQuote("alloys",day);
  const resources={alloys:100};
  const result=calculateResourceTrade({
    resources,businesses:{},research:{},coins:Number.MAX_SAFE_INTEGER-quote.sellPrice+1,
    id:"alloys",side:"sell",quantity:1,timestamp:day
  });
  assert.equal(result.ok,false);
  assert.equal(result.reason,"BALANCE_CAP");
  assert.equal(result.total,quote.sellPrice);
  assert.deepEqual(resources,{alloys:100});
  const exact=calculateResourceTrade({
    resources,businesses:{},research:{},coins:Number.MAX_SAFE_INTEGER-quote.sellPrice,
    id:"alloys",side:"sell",quantity:1,timestamp:day
  });
  assert.equal(exact.ok,true);
  assert.equal(exact.coinDelta,quote.sellPrice);
});


test("market rejects malformed fractional or unsafe coin balances without mutating inputs", () => {
  const base = { resources: { food: 10 }, businesses: {}, research: {}, id: "food", quantity: 1, timestamp: day };
  for (const coins of [Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1, -1]) {
    const buy = calculateResourceTrade({ ...base, coins, side: "buy" });
    assert.equal(buy.ok, false);
    assert.equal(buy.reason, "INSUFFICIENT_FUNDS");
    const sell = calculateResourceTrade({ ...base, coins, side: "sell" });
    assert.equal(sell.ok, false);
    assert.equal(sell.reason, "BALANCE_CAP");
  }
  assert.deepEqual(base.resources, { food: 10 });
});


test("fractional balances from passive income remain spendable in the resource market", () => {
  const base = { resources: { food: 10 }, businesses: {}, research: {}, id: "food", quantity: 1, timestamp: day };
  const quote = getResourceMarketQuote("food", day);
  const coins = quote.buyPrice + 0.375;
  const buy = calculateResourceTrade({ ...base, coins, side: "buy" });
  assert.equal(buy.ok, true);
  assert.equal(coins + buy.coinDelta, 0.375);
  const sell = calculateResourceTrade({ ...base, coins: 12.625, side: "sell" });
  assert.equal(sell.ok, true);
  assert.equal(sell.coinDelta, quote.sellPrice);
});


test("market quote rejects timestamps outside the supported JavaScript date range", () => {
  for (const timestamp of [Number.NaN, Number.POSITIVE_INFINITY, -1, 8_640_000_000_000_001, Number.MAX_SAFE_INTEGER]) {
    assert.equal(getResourceMarketQuote("food", timestamp), null);
  }
  assert.ok(getResourceMarketQuote("food", 8_640_000_000_000_000));
});
