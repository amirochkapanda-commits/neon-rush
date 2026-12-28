import test from "node:test";
import assert from "node:assert/strict";
import { findNextAvailableBusiness } from "../progression-goals.mjs";

const catalog = [
  { id: "kiosk", unlock: 1 },
  { id: "factory", unlock: 5 },
  { id: "partner", unlock: 1, referralRequired: 3 },
  { id: "global", unlock: 1, referralRequired: 5 }
];

test("selects the first unowned business whose level and referral gates are satisfied", () => {
  assert.equal(findNextAvailableBusiness(catalog, {
    level: 1, businesses: {}, referralCount: 0
  }).id, "kiosk");
  assert.equal(findNextAvailableBusiness(catalog, {
    level: 5, businesses: { kiosk: 1 }, referralCount: 0
  }).id, "factory");
});

test("does not recommend a referral business before verified referrals meet its gate", () => {
  assert.equal(findNextAvailableBusiness(catalog.slice(2), {
    level: 20, businesses: {}, referralCount: 2
  }), null);
  assert.equal(findNextAvailableBusiness(catalog.slice(2), {
    level: 20, businesses: {}, referralCount: 3
  }).id, "partner");
  assert.equal(findNextAvailableBusiness(catalog.slice(2), {
    level: 20, businesses: { partner: 1 }, referralCount: 4
  }), null);
  assert.equal(findNextAvailableBusiness(catalog.slice(2), {
    level: 20, businesses: {}, referralCount: 5
  }).id, "partner");
});

test("respects level gates and skips already owned enterprises", () => {
  assert.equal(findNextAvailableBusiness(catalog.slice(1, 2), {
    level: 4, businesses: { kiosk: 1 }, referralCount: 10
  }), null);
  assert.equal(findNextAvailableBusiness(catalog, {
    level: 5, businesses: { kiosk: 1, factory: 1 }, referralCount: 10
  }).id, "partner");
});

test("malformed counts cannot unlock referral or level gated enterprises", () => {
  assert.equal(findNextAvailableBusiness(catalog.slice(2), {
    level: 100, businesses: {}, referralCount: "not-a-number"
  }), null);
  assert.equal(findNextAvailableBusiness(catalog.slice(2), {
    level: "invalid", businesses: {}, referralCount: 100
  }), null);
  assert.equal(findNextAvailableBusiness(null, {}), null);
});
