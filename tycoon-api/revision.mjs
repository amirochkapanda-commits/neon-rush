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
