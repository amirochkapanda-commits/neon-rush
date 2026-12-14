import test from "node:test";
import assert from "node:assert/strict";
import { parseExpectedRevision, RevisionHeaderError } from "../revision.mjs";
test("accepts canonical non-negative game revisions", () => {
  assert.equal(parseExpectedRevision("0"), 0);
  assert.equal(parseExpectedRevision("1"), 1);
  assert.equal(parseExpectedRevision("9007199254740991"), Number.MAX_SAFE_INTEGER);
});
test("rejects missing, non-canonical, negative and unsafe revisions", () => {
  for (const value of [undefined, "", "00", "-1", "+1", "1.0", " 1", "1 ", "1e2", "9007199254740992", ["1","2"]]) {
    assert.throws(() => parseExpectedRevision(value), error => error instanceof RevisionHeaderError && error.status === 400);
  }
});

import { assertExpectedRevision, incrementRevision, RevisionConflictError, RevisionStateError } from "../revision.mjs";
test("accepts matching revisions and rejects stale concurrent writes", () => {
  assert.equal(assertExpectedRevision(4, 4), undefined);
  assert.throws(() => assertExpectedRevision(3, 4), error => error instanceof RevisionConflictError && error.status === 409);
});
test("increments revisions monotonically and rejects unsafe revision state", () => {
  assert.equal(incrementRevision(0), 1);
  assert.equal(incrementRevision(41), 42);
  assert.throws(() => incrementRevision(Number.MAX_SAFE_INTEGER), RevisionStateError);
  assert.throws(() => assertExpectedRevision(-1, 0), RevisionStateError);
});
