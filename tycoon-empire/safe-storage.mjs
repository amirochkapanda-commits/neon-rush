// A guarded Web Storage adapter for restricted/private browser contexts.
export function createSafeStorage(getStorage) {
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
          return value == null ? null : String(value);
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
          return;
        } catch {
          fallback();
        }
      }
      memory.clear();
    }
  };
}
