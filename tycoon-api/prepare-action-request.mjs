import { requireIdempotencyKey, hashActionPayload } from "./idempotency.mjs";
import { parseExpectedRevision } from "./revision.mjs";
import { readJsonRequest } from "./request-body.mjs";
import { validateGameAction } from "./game.mjs";

// Complete all bounded, deterministic request validation before touching the database limiter.
export async function prepareActionRequest(req) {
  const idempotencyKey = requireIdempotencyKey(req.headers["idempotency-key"]);
  const expectedRevision = parseExpectedRevision(req.headers["x-game-revision"]);
  const action = validateGameAction(await readJsonRequest(req));
  return Object.freeze({
    idempotencyKey,
    expectedRevision,
    action,
    actionHash: hashActionPayload(action)
  });
}
