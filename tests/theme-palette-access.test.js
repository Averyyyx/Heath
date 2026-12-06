'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('every Hearth Plus palette is selectable in both light and dark modes', () => {
  const theme = read('src/renderer/src/lib/theme.ts');
  const picker = read('src/renderer/src/features/appearance/ThemePalettePicker.tsx');
  const css = read('src/renderer/src/styles/theme-palettes.css');
  const palettes = ['graphite', 'sage', 'ocean', 'plum', 'sand', 'ember-gradient', 'coast-gradient'];

  for (const palette of palettes) {
    assert.match(theme, new RegExp(`'${palette}'`), `theme registry is missing ${palette}`);
    assert.match(picker, new RegExp(`id: '${palette}'`), `picker is missing ${palette}`);
    assert.match(css, new RegExp(`:root\\[data-palette='${palette}'\\]:is\\(\\[data-theme='light'\\]`), `light tokens are missing ${palette}`);
    assert.match(css, new RegExp(`:root\\[data-theme='dark'\\]\\[data-palette='${palette}'\\]`), `dark tokens are missing ${palette}`);
    assert.match(css, new RegExp(`:root\\[data-theme='system'\\]\\[data-palette='${palette}'\\]`), `system dark tokens are missing ${palette}`);
  }
});

test('premium palette cards route locked selections to Hearth Plus', () => {
  const picker = read('src/renderer/src/features/appearance/ThemePalettePicker.tsx');
  assert.match(picker, /const locked = palette\.plus && !hasPlus/);
  assert.match(picker, /locked \? onOpenPlus\(\) : onSelect\(palette\.id\)/);
  assert.match(picker, /plus: true/);
});

test('server-side appearance settings remain the authority for premium palettes', () => {
  const service = read('src/server/services/user-settings.js');
  const tests = read('src/server/services/user-settings.test.js');
  assert.match(service, /premiumAccents\.includes\(requestedAccent\) && !selectActiveSubscription\.get\(userId\)/);
  assert.match(tests, /premium palettes are rejected server-side without an active subscription/);
  assert.match(tests, /active Hearth Plus subscribers can save premium palettes/);
});
