const BACKUP_SUFFIX = "::previous";

function decodeSavedState(raw) {
  if (typeof raw !== "string" || raw.length === 0) return null;
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    if (typeof value.coins !== "number" || !Number.isFinite(value.coins) || value.coins < 0) return null;
    if (!value.businesses || typeof value.businesses !== "object" || Array.isArray(value.businesses)) return null;
    if (!value.daily || typeof value.daily !== "object" || Array.isArray(value.daily)) return null;
    return value;
  } catch {
    return null;
  }
}

export function loadStoredState(storage, key) {
  if (!storage || typeof key !== "string" || key.length === 0) {
    throw new TypeError("A storage object and non-empty key are required.");
  }

  const currentRaw = storage.getItem(key);
  const current = decodeSavedState(currentRaw);
  if (current) return { state: current, recovered: false, corrupt: false };

  const previousRaw = storage.getItem(key + BACKUP_SUFFIX);
  const previous = decodeSavedState(previousRaw);
  if (previous) return { state: previous, recovered: true, corrupt: false };

  return {
    state: null,
    recovered: false,
    corrupt: currentRaw !== null || previousRaw !== null
  };
}

export function saveStoredState(storage, key, state) {
  if (!storage || typeof key !== "string" || key.length === 0) {
    throw new TypeError("A storage object and non-empty key are required.");
  }

  const serialized = JSON.stringify(state);
  if (!decodeSavedState(serialized)) {
    throw new TypeError("Refusing to store an invalid TYCOON EMPIRE save.");
  }

  const currentRaw = storage.getItem(key);
  if (decodeSavedState(currentRaw)) {
    try {
      storage.setItem(key + BACKUP_SUFFIX, currentRaw);
    } catch {
      // Keep saving the newest state even when the previous-copy slot is full.
    }
  }

  storage.setItem(key, serialized);
}

export function clearStoredState(storage, key) {
  if (!storage || typeof key !== "string" || key.length === 0) {
    throw new TypeError("A storage object and non-empty key are required.");
  }
  storage.removeItem(key);
  storage.removeItem(key + BACKUP_SUFFIX);
}


export function resetStoredState(storage, key, state) {
  if (!storage || typeof key !== "string" || key.length === 0) {
    throw new TypeError("A storage object and non-empty key are required.");
  }

  const serialized = JSON.stringify(state);
  if (!decodeSavedState(serialized)) {
    throw new TypeError("Refusing to store an invalid TYCOON EMPIRE save.");
  }

  // Write the clean primary snapshot first. If this fails, the old save remains intact.
  storage.setItem(key, serialized);
  try {
    storage.removeItem(key + BACKUP_SUFFIX);
    return true;
  } catch {
    // The primary snapshot is already the reset state and takes precedence on reload.
    return false;
  }
}
