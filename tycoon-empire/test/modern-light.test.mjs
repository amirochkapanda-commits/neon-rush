import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../modern-light.css", import.meta.url), "utf8");

test("Modern Light stylesheet is loaded as a versioned layer without changing gameplay modules", () => {
  assert.match(html, /<link rel="stylesheet" href="\.\/modern-light\.css\?v=0\.1\.0">/);
  assert.match(html, /name="theme-color" content="#f5f7f2"/);
  assert.match(html, /setHeaderColor\("#f5f7f2"\)/);
  assert.match(html, /setBackgroundColor\("#f4f7f2"\)/);
  assert.doesNotMatch(html, /html\{[^}]*touch-action:\s*manipulation/i);
  assert.match(html, /\.tap-button\{[^}]*touch-action:\s*manipulation/i);
  assert.match(html, /id="tapButton"/);
  assert.match(html, /id="businessScreen"/);
  assert.match(html, /id="tasksScreen"/);
  assert.match(html, /id="friendsScreen"/);
  assert.match(html, /id="ratingScreen"/);
});

test("Modern Light defines a readable light palette and accessible focus states", () => {
  assert.match(css, /color-scheme:\s*light/);
  assert.match(css, /--bg:\s*#f4f7f2/);
  assert.match(css, /--text:\s*#1b2b20/);
  assert.match(css, /--muted:\s*#647568/);
  assert.match(css, /button:focus-visible/);
  assert.match(css, /outline:\s*2px solid #267848/);
});

test("Modern Light restyles all five game tabs and their core interactive surfaces", () => {
  for (const selector of [
    "#homeScreen .tap-panel",
    "#homeScreen .hero",
    "#businessScreen .business",
    "#businessScreen .research",
    "#tasksScreen .quest",
    "#friendsScreen .referral-desk",
    "#ratingScreen .ranking-sheet",
    "#profileScreen .dossier-ledger",
    ".nav"
  ]) {
    assert.ok(css.includes(selector), `missing light-theme coverage for ${selector}`);
  }
  assert.match(css, /#businessScreen \.business \.biz-actions \.buy-btn/);
  assert.match(css, /#tasksScreen \.claim-btn\.ready/);
});

test("Modern Light preserves compact layouts and reduced-motion preferences", () => {
  assert.match(css, /@media \(max-width: 390px\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.doesNotMatch(css, /user-scalable\s*=\s*no|maximum-scale\s*=\s*1/i);
});
