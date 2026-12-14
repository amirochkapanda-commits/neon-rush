export class RequestBodyError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = "RequestBodyError";
    this.code = code;
    this.status = status;
  }
}

export async function readJsonRequest(req, maxBytes = 4096) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new TypeError("maxBytes must be a positive safe integer");
  }

  const contentType = String(req.headers?.["content-type"] || "").split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    throw new RequestBodyError("INVALID_CONTENT_TYPE", "Content-Type must be application/json.");
  }

  const declaredLength = req.headers?.["content-length"];
  if (declaredLength !== undefined) {
    if (typeof declaredLength !== "string" || !/^\d+$/.test(declaredLength)) {
      throw new RequestBodyError("INVALID_CONTENT_LENGTH", "Content-Length is invalid.");
    }
    const length = Number(declaredLength);
    if (!Number.isSafeInteger(length)) {
      throw new RequestBodyError("INVALID_CONTENT_LENGTH", "Content-Length is invalid.");
    }
    if (length > maxBytes) {
      throw new RequestBodyError("BODY_TOO_LARGE", "Request body is too large.", 413);
    }
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    if (size > maxBytes) {
      throw new RequestBodyError("BODY_TOO_LARGE", "Request body is too large.", 413);
    }
    chunks.push(bytes);
  }

  if (size === 0) {
    throw new RequestBodyError("EMPTY_BODY", "Request body must not be empty.");
  }

  let source;
  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
  } catch {
    throw new RequestBodyError("INVALID_UTF8", "Request body must use valid UTF-8.");
  }

  try {
    return JSON.parse(source);
  } catch {
    throw new RequestBodyError("INVALID_JSON", "Request body must be valid JSON.");
  }
}
