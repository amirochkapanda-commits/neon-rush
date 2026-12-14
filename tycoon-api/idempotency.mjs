import { createHash } from "node:crypto";

export class IdempotencyKeyError extends Error {
  constructor() {
    super("A valid Idempotency-Key header is required.");
    this.name = "IdempotencyKeyError";
    this.code = "INVALID_IDEMPOTENCY_KEY";
    this.status = 400;
  }
}

const SAFE_KEY = /^[A-Za-z0-9._:-]{8,128}$/;

function stableJson(value) {
  if (Array.isArray(value)) return value.map(stableJson);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value).sort().map(key => [key, stableJson(value[key])])
    );
  }
  return value;
}

export function hashActionPayload(payload) {
  return createHash("sha256").update(JSON.stringify(stableJson(payload))).digest("hex");
}

export function requireIdempotencyKey(value) {
  if (typeof value !== "string" || !SAFE_KEY.test(value)) {
    throw new IdempotencyKeyError();
  }
  return value;
}
