export async function fetchReferralJson(
  url,
  options = {},
  {
    fetchImpl = globalThis.fetch,
    AbortControllerImpl = globalThis.AbortController,
    timeoutMs = 5000
  } = {}
) {
  if (typeof fetchImpl !== "function") throw new TypeError("fetchImpl must be a function");
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) {
    throw new TypeError("timeoutMs must be an integer between 1 and 60000");
  }

  const controller = typeof AbortControllerImpl === "function" ? new AbortControllerImpl() : null;
  let timeoutId = null;
  const operation = (async () => {
    const response = await fetchImpl(url, {
      ...options,
      ...(controller ? { signal: controller.signal } : {})
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch (error) {
      if (response.ok) throw error;
    }
    return { response, payload };
  })();

  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      controller?.abort();
      const error = new Error("The referral service did not respond in time.");
      error.code = "REQUEST_TIMEOUT";
      reject(error);
    }, timeoutMs);
  });

  try {
    return await Promise.race([operation, timeout]);
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }
}
