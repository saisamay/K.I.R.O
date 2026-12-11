'use strict';
// Regression guard for KIRO player availability on Android WebView.
//
// Lock in the recovered inset-based layout. Browser and emulator checks
// exercise actual rendering separately.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', 'Android-App', 'app', 'src', 'main', 'assets');
const stylesheets = ['scroll.css', 'kiro-ui.css'].map(file => ({
  file,
  css: fs.readFileSync(path.join(root, file), 'utf8')
}));

function dialogRules(css) {
  return [...css.matchAll(/#game-dialog:not\(\[hidden\]\)\s*\{([^}]*)\}/g)].map(match => match[1]);
}

test('game dialog fills the WebView without viewport units', () => {
  for (const { file, css } of stylesheets) {
    const rules = dialogRules(css);
    assert.ok(rules.length > 0, file + ' must style #game-dialog:not([hidden])');
    for (const body of rules) {
      assert.match(body, /position\s*:\s*fixed/, file + ' dialog must be fixed');
      assert.match(body, /inset\s*:\s*0/, file + ' dialog must stretch from inset:0');
      assert.match(body, /height\s*:\s*auto/, file + ' dialog must use height:auto');
      assert.doesNotMatch(body, /height\s*:\s*(?:100%|100vh|100dvh|100svh|100lvh)\b/, file + ' dialog must not size from the layout viewport');
    }
  }
});

test('the winning dialog rule keeps inset stretching and drops the explicit height', () => {
  const winning = dialogRules(stylesheets.at(-1).css).at(-1);
  assert.match(winning, /position\s*:\s*fixed/);
  assert.match(winning, /inset\s*:\s*0/);
  assert.match(winning, /height\s*:\s*auto/);
});
