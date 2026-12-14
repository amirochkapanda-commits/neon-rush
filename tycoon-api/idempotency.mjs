export class IdempotencyKeyError extends Error {
  constructor() {
    super("A valid Idempotency-Key header is required.");
    this.name = "IdempotencyKeyError";
    this.code = "INVALID_IDEMPOTENCY_KEY";
    this.status = 400;
  }
}

const SAFE_KEY = /^[A-Za-z0-9._:-]{8,128}$/;

export function requireIdempotencyKey(value) {
  if (typeof value !== "string" || !SAFE_KEY.test(value)) {
    throw new IdempotencyKeyError();
  }
  return value;
}
