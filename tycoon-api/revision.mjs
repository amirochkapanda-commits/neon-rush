export class RevisionHeaderError extends Error {
  constructor() {
    super("A valid X-Game-Revision header is required.");
    this.name = "RevisionHeaderError";
    this.code = "INVALID_GAME_REVISION";
    this.status = 400;
  }
}
export function parseExpectedRevision(value) {
  if (typeof value !== "string" || !/^(0|[1-9]\d{0,15})$/.test(value)) throw new RevisionHeaderError();
  const revision = Number(value);
  if (!Number.isSafeInteger(revision) || revision < 0) throw new RevisionHeaderError();
  return revision;
}

export class RevisionConflictError extends Error {
  constructor() {
    super("Player progress changed on another device. Refresh the session before retrying.");
    this.name = "RevisionConflictError";
    this.code = "REVISION_CONFLICT";
    this.status = 409;
  }
}
export class RevisionStateError extends Error {
  constructor() {
    super("Player revision is invalid or exhausted.");
    this.name = "RevisionStateError";
    this.code = "INVALID_PLAYER_REVISION";
    this.status = 500;
  }
}
export function assertExpectedRevision(expected, actual) {
  if (!Number.isSafeInteger(expected) || expected < 0 ||
      !Number.isSafeInteger(actual) || actual < 0) throw new RevisionStateError();
  if (expected !== actual) throw new RevisionConflictError();
}
export function incrementRevision(current) {
  if (!Number.isSafeInteger(current) || current < 0 || current >= Number.MAX_SAFE_INTEGER) {
    throw new RevisionStateError();
  }
  return current + 1;
}
