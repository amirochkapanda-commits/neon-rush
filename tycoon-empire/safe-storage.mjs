// A guarded Web Storage adapter for restricted/private browser contexts.
export function createSafeStorage(getStorage) {
  // Keep a shadow copy of keys observed through this adapter. If Web Storage
  // becomes unavailable later, already-read progress remains available in memory.
  const memory = new Map();
  let backend = null;
  let persistent = false;

  try {
    backend = typeof getStorage === "function" ? getStorage() : getStorage;
    persistent = !!backend;
  } catch {
    backend = null;
  }

  function fallback() {
    backend = null;
    persistent = false;
  }

  return {
    get persistent() { return persistent; },
    getItem(key) {
      const name = String(key);
      if (backend) {
        try {
          const value = backend.getItem(name);
          if (value == null) {
            memory.delete(name);
            return null;
          }
          const serialized = String(value);
          memory.set(name, serialized);
          return serialized;
        } catch {
          fallback();
        }
      }
      return memory.has(name) ? memory.get(name) : null;
    },
    setItem(key, value) {
      const name = String(key);
      const serialized = String(value);
      if (backend) {
        try {
          backend.setItem(name, serialized);
          memory.set(name, serialized);
          return;
        } catch {
          fallback();
        }
      }
      memory.set(name, serialized);
    },
    removeItem(key) {
      const name = String(key);
      if (backend) {
        try {
          backend.removeItem(name);
          memory.delete(name);
          return;
        } catch {
          fallback();
        }
      }
      memory.delete(name);
    },
    clear() {
      if (backend) {
        try {
          backend.clear();
          memory.clear();
          return;
        } catch {
          fallback();
        }
      }
      memory.clear();
    }
  };
}
