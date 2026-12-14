import test from "node:test";
import assert from "node:assert/strict";
import {
  BUSINESS_DOCTRINES, getBusinessDoctrine, canChooseBusinessDoctrine,
  businessDoctrineMultiplier
} from "../business-doctrines.mjs";

test("doctrine selection requires level five and ownership in its sector", () => {
  assert.equal(canChooseBusinessDoctrine("consumer", { kiosk: 1 }, 4), false);
  assert.equal(canChooseBusinessDoctrine("consumer", { factory: 1 }, 5), false);
  assert.equal(canChooseBusinessDoctrine("consumer", { market: 1 }, 5), true);
});

test("doctrine bonuses apply only to businesses in the selected portfolio", () => {
  assert.equal(businessDoctrineMultiplier("consumer", "market"), 1.14);
  assert.equal(businessDoctrineMultiplier("consumer", "factory"), 1);
  assert.equal(businessDoctrineMultiplier("industrial", "factory"), 1.17);
  assert.equal(businessDoctrineMultiplier("innovation", "space"), 1.2);
});

test("unknown doctrines and malformed ownership cannot grant bonuses", () => {
  assert.equal(getBusinessDoctrine("unknown"), null);
  assert.equal(businessDoctrineMultiplier("unknown", "kiosk"), 1);
  assert.equal(canChooseBusinessDoctrine("consumer", { kiosk: "1" }, 5), false);
  assert.equal(BUSINESS_DOCTRINES.length, 3);
});
