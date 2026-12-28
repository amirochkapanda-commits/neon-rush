export const RESOURCE_NETWORKS = Object.freeze([
  Object.freeze({ id:"food", name:"Продовольствие", icon:"🥬", sourceId:"market", targetId:"restaurant", outputPerSupplierHour:30, demandPerTargetHour:10 }),
  Object.freeze({ id:"components", name:"Комплектующие", icon:"⚙️", sourceId:"workshop", targetId:"factory", outputPerSupplierHour:24, demandPerTargetHour:8 }),
  Object.freeze({ id:"data", name:"Вычислительные мощности", icon:"🧠", sourceId:"tech", targetId:"tower", outputPerSupplierHour:20, demandPerTargetHour:10 }),
  Object.freeze({ id:"alloys", name:"Сплавы", icon:"🛰️", sourceId:"factory", targetId:"space", outputPerSupplierHour:12, demandPerTargetHour:6 })
]);
import { OFFLINE_CAP_HOURS } from "./offline-rules.mjs";

const HOUR_MS = 60 * 60 * 1000;
const STEP_MS = 60 * 1000;
const MAX_STOCK = 1_000_000;
function count(value) { return Number.isSafeInteger(value) && value > 0 ? Math.min(value, 1_000_000) : 0; }
export function sanitizeResources(raw) {
  const result = {};
  for (const item of RESOURCE_NETWORKS) {
    const value = raw && typeof raw === "object" && !Array.isArray(raw) ? raw[item.id] : 0;
    result[item.id] = Number.isFinite(value) ? Math.min(MAX_STOCK, Math.max(0, value)) : 0;
  }
  return result;
}
export function warehouseCapacity(businesses = {}, research = {}) {
  const logistics = Number.isSafeInteger(research?.logistics) && research.logistics >= 0 && research.logistics <= 3 ? research.logistics : 0;
  const owned = Object.values(businesses && typeof businesses === "object" && !Array.isArray(businesses) ? businesses : {})
    .reduce((sum, value) => sum + count(value), 0);
  return Math.min(MAX_STOCK, 500 + logistics * 250 + owned * 50);
}
export function calculateResourceCoverage(resources = {}, businesses = {}) {
  const stock = sanitizeResources(resources);
  return Object.fromEntries(RESOURCE_NETWORKS.map(item => {
    const suppliers = count(businesses?.[item.sourceId]);
    const consumers = count(businesses?.[item.targetId]);
    const production = suppliers * item.outputPerSupplierHour;
    const demand = consumers * item.demandPerTargetHour;
    const coverage = demand === 0 ? 1 : Math.min(1, (stock[item.id] + production) / demand);
    return [item.id, coverage];
  }));
}
export function resourceAdjustedChainMultiplier(chainMultiplier, resourceCoverage = 1, baselineCoverage = 0) {
  const multiplier = Number.isFinite(chainMultiplier) && chainMultiplier >= 1 ? chainMultiplier : 1;
  const available = Number.isFinite(resourceCoverage) ? Math.min(1, Math.max(0, resourceCoverage)) : 0;
  const baseline = Number.isFinite(baselineCoverage) ? Math.min(1, Math.max(0, baselineCoverage)) : 0;
  return 1 + (multiplier - 1) * Math.min(available, baseline);
}
export function simulateResourceEconomy(resources, businesses, research, elapsedMs) {
  const inventory = sanitizeResources(resources);
  const capacity = warehouseCapacity(businesses, research);
  const elapsed = Number.isFinite(elapsedMs) ? Math.min(OFFLINE_CAP_HOURS * HOUR_MS, Math.max(0, elapsedMs)) : 0;
  const weightedCoverage = Object.fromEntries(RESOURCE_NETWORKS.map(item => [item.id, 0]));
  if (elapsed === 0) {
    const coverage = calculateResourceCoverage(inventory, businesses);
    return { resources: inventory, capacity, coverage, elapsedMs: 0 };
  }
  let remaining = elapsed;
  while (remaining > 0) {
    const step = Math.min(STEP_MS, remaining);
    const hours = step / HOUR_MS;
    const previousInventory = { ...inventory };
    for (const item of RESOURCE_NETWORKS) {
      const suppliers = count(businesses?.[item.sourceId]);
      const consumers = count(businesses?.[item.targetId]);
      const produced = suppliers * item.outputPerSupplierHour * hours;
      const demand = consumers * item.demandPerTargetHour * hours;
      const available = inventory[item.id] + produced;
      const coverage = demand > 0 ? Math.min(1, available / demand) : 1;
      weightedCoverage[item.id] += coverage * step;
      inventory[item.id] = Math.max(0, available - Math.min(available, demand));
    }
    // Capacity is shared by the whole warehouse, not independently granted to
    // every resource. Preserve previously stored stock and trim only net new
    // production when it would exceed the shared limit.
    const previousTotal = RESOURCE_NETWORKS.reduce((sum, item) => sum + previousInventory[item.id], 0);
    const currentTotal = RESOURCE_NETWORKS.reduce((sum, item) => sum + inventory[item.id], 0);
    const allowedTotal = previousTotal > capacity ? previousTotal : capacity;
    let overflow = Math.max(0, currentTotal - allowedTotal);
    for (let index = RESOURCE_NETWORKS.length - 1; index >= 0 && overflow > 0; index--) {
      const id = RESOURCE_NETWORKS[index].id;
      const producedSurplus = Math.max(0, inventory[id] - previousInventory[id]);
      const removed = Math.min(overflow, producedSurplus);
      inventory[id] -= removed;
      overflow -= removed;
    }
    remaining -= step;
  }
  const coverage = Object.fromEntries(RESOURCE_NETWORKS.map(item => [item.id, weightedCoverage[item.id] / elapsed]));
  return { resources: inventory, capacity, coverage, elapsedMs: elapsed };
}
