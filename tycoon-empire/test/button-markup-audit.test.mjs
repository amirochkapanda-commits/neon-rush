import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("all button elements declare exactly one non-submitting button type", () => {
  const buttons = [...html.matchAll(/<button\b[^>]*>/g)].map(([tag]) => tag);
  assert.ok(buttons.length >= 20, "the markup audit should cover the full button set");
  for (const [index, tag] of buttons.entries()) {
    const types = [...tag.matchAll(/\btype="([^"]+)"/g)].map(([, value]) => value);
    assert.deepEqual(types, ["button"], `button ${index + 1} must have exactly one type=button`);
  }
});

test("static and template buttons expose a visible or explicit accessible name", () => {
  const buttons = [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)];
  assert.ok(buttons.length >= 20, "the audit must inspect static and template buttons");
  for (const [index, [, attributes, body]] of buttons.entries()) {
    const explicitName = /\baria-label=/.test(attributes);
    const localizedName = /\bdata-i18n(?:-[\w-]+)?=/.test(attributes + body);
    const visibleName = body.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    assert.ok(explicitName || localizedName || visibleName.length > 0,
      `button ${index + 1} must not be unnamed`);
  }
});

test("static HTML element IDs are unique", () => {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => id);
  const seen = new Set();
  const duplicates = new Set();
  for (const id of ids) {
    if (seen.has(id)) duplicates.add(id);
    seen.add(id);
  }
  assert.deepEqual([...duplicates], [], "duplicate IDs make labels and navigation targets ambiguous");
});

test("static accessibility ID references resolve to existing unique elements", () => {
  const ids = new Set([...html.matchAll(/\\bid="([^"]+)"/g)].map(([, id]) => id));
  const referenceAttributes = ["aria-labelledby", "aria-describedby", "aria-controls", "aria-owns", "for"];
  const missing = [];
  for (const attribute of referenceAttributes) {
    const pattern = new RegExp("\\\\b" + attribute + '="([^"]+)"', "g");
    for (const [, value] of html.matchAll(pattern)) {
      for (const id of value.trim().split(/\\s+/)) {
        if (!ids.has(id)) missing.push(attribute + " -> " + id);
      }
    }
  }
  assert.deepEqual(missing, [], "accessibility references must point to existing HTML IDs");
});
