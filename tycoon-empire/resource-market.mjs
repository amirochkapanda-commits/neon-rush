import { RESOURCE_NETWORKS, sanitizeResources, warehouseCapacity } from "./resource-economy.mjs";
import { utcDate, MAX_DATE_TIMESTAMP } from "./daily-rules.mjs";

const BASE_PRICES = Object.freeze({ food:4, components:12, data:28, alloys:55 });
export const MAX_RESOURCE_TRADE = 10000;
const MAX_TRADE = MAX_RESOURCE_TRADE;
const MAX_BALANCE = Number.MAX_SAFE_INTEGER;
function validResource(id) { return RESOURCE_NETWORKS.some(item => item.id === id); }
function daySeed(day, id) {
  let hash = 2166136261;
  const source = day + ":" + id;
  for (let i=0;i<source.length;i++) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash,16777619);
  }
  return hash >>> 0;
}
export function getResourceMarketQuote(id, timestamp = Date.now()) {
  if (!validResource(id) || !Number.isFinite(timestamp) || timestamp < 0 || timestamp > MAX_DATE_TIMESTAMP) return null;
  const day = utcDate(timestamp);
  const variation = 0.85 + (daySeed(day,id) % 301) / 1000;
  const buyPrice = Math.max(1,Math.round(BASE_PRICES[id] * variation));
  const sellPrice = Math.max(1,Math.floor(buyPrice * 0.7));
  return Object.freeze({ id, day, basePrice:BASE_PRICES[id], variation, buyPrice, sellPrice, spreadPercent:Math.round((1-sellPrice/buyPrice)*100) });
}
export function calculateResourceTrade({ resources, businesses, research, coins, id, side, quantity, timestamp = Date.now() }) {
  const quote = getResourceMarketQuote(id,timestamp);
  if (!quote) return { ok:false, reason:"UNKNOWN_RESOURCE" };
  if (side !== "buy" && side !== "sell") return { ok:false, reason:"INVALID_SIDE" };
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_TRADE) return { ok:false, reason:"INVALID_QUANTITY" };
  const inventory = sanitizeResources(resources);
  const capacity = warehouseCapacity(businesses,research);
  const unitPrice = side === "buy" ? quote.buyPrice : quote.sellPrice;
  const total = unitPrice * quantity;
  if (!Number.isSafeInteger(total)) return { ok:false, reason:"INVALID_TOTAL" };
  if (side === "buy") {
    const totalStock = RESOURCE_NETWORKS.reduce((sum, item) => sum + inventory[item.id], 0);
    if (totalStock + quantity > capacity) {
      return { ok:false, reason:"WAREHOUSE_FULL", quote, capacity, stock:totalStock, resourceStock:inventory[id] };
    }
    if (!Number.isFinite(coins) || coins < 0 || coins > MAX_BALANCE || coins < total) return { ok:false, reason:"INSUFFICIENT_FUNDS", quote, total };
    inventory[id] += quantity;
    return { ok:true, id, side, quantity, unitPrice, total, resources:inventory, coinDelta:-total, quote, capacity };
  }
  if (inventory[id] < quantity) return { ok:false, reason:"INSUFFICIENT_STOCK", quote, stock:inventory[id] };
  if (!Number.isFinite(coins) || coins < 0 || coins > MAX_BALANCE || total > MAX_BALANCE - coins) {
    return { ok:false, reason:"BALANCE_CAP", quote, total };
  }
  inventory[id] -= quantity;
  return { ok:true, id, side, quantity, unitPrice, total, resources:inventory, coinDelta:total, quote, capacity };
}
