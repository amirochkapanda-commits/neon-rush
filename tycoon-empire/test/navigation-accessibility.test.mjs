import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../modern-light.css", import.meta.url), "utf8");
const moduleMatch = html.match(/<script type="module">([\s\S]*?)<\/script>/);
assert.ok(moduleMatch, "the frontend module must exist");
const source = moduleMatch[1].replace(/^\s*import\s+.*?;\s*$/gm, "");

test("the profile shortcut exposes the active destination to assistive technology", () => {
  assert.match(html, /<button class="profile-chip" id="profileShortcut"[^>]*aria-controls="profileScreen"/);
  const goStart = source.indexOf("function go(tab");
  const backStart = source.indexOf("function handleTelegramBackButton", goStart);
  assert.ok(goStart >= 0 && backStart > goStart, "tab navigation function must exist");
  const go = source.slice(goStart, backStart);
  assert.match(go, /const profileShortcut=\$\("profileShortcut"\)/);
  assert.match(go, /if\(tab==="profile"\)profileShortcut\.setAttribute\("aria-current","page"\)/);
  assert.match(go, /else profileShortcut\.removeAttribute\("aria-current"\)/);
  assert.match(go, /if\(active\)el\.setAttribute\("aria-current","page"\);else el\.removeAttribute\("aria-current"\)/);
});

test("the current profile destination has a visible Modern Light selected state", () => {
  assert.match(css, /#profileShortcut\[aria-current="page"\]\s*\{/);
  assert.match(css, /#profileShortcut\[aria-current="page"\][\s\S]*?background:\s*#e8f3e5/);
});
