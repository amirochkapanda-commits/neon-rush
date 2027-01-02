import test from "node:test";
import assert from "node:assert/strict";
import { createSafeStorage } from "../safe-storage.mjs";

test("restricted storage getter falls back to a volatile in-memory store", () => {
  const storage = createSafeStorage(() => { throw new DOMException("Blocked", "SecurityError"); });
  assert.equal(storage.persistent, false);
  assert.equal(storage.getItem("progress"), null);
  storage.setItem("progress", JSON.stringify({ coins: 42 }));
  assert.equal(storage.getItem("progress"), JSON.stringify({ coins: 42 }));
  assert.equal(storage.persistent, false);
});

test("storage access failures during use switch safely to memory", () => {
  const backing = new Map();
  const nativeStorage = {
    getItem(key) { return backing.get(key) ?? null; },
    setItem(key, value) { throw new DOMException("Quota denied", "QuotaExceededError"); },
    removeItem(key) { backing.delete(key); },
    clear() { backing.clear(); }
  };
  const storage = createSafeStorage(() => nativeStorage);
  assert.equal(storage.persistent, true);
  storage.setItem("revision", "7");
  assert.equal(storage.persistent, false);
  assert.equal(storage.getItem("revision"), "7");
});

test("working browser storage remains persistent and string-compatible", () => {
  const values = new Map();
  const nativeStorage = {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, value); },
    removeItem(key) { values.delete(key); },
    clear() { values.clear(); }
  };
  const storage = createSafeStorage(() => nativeStorage);
  storage.setItem("coins", 125);
  assert.equal(storage.getItem("coins"), "125");
  assert.equal(storage.persistent, true);
  storage.removeItem("coins");
  assert.equal(storage.getItem("coins"), null);
});


test("previously read progress remains available after browser storage fails", () => {
  const values = new Map([["player", JSON.stringify({ coins: 900 })]]);
  const nativeStorage = {
    getItem(key) { return values.get(key) ?? null; },
    setItem() { throw new DOMException("Quota denied", "QuotaExceededError"); },
    removeItem(key) { values.delete(key); },
    clear() { values.clear(); }
  };
  const storage = createSafeStorage(() => nativeStorage);

  assert.equal(storage.getItem("player"), JSON.stringify({ coins: 900 }));
  storage.setItem("settings", "compact");
  assert.equal(storage.persistent, false);
  assert.equal(storage.getItem("player"), JSON.stringify({ coins: 900 }));
  assert.equal(storage.getItem("settings"), "compact");
});
