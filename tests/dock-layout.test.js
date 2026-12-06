const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const app = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/src/App.tsx'), 'utf8');
const stylesDir = path.join(__dirname, '..', 'src/renderer/src/styles');
const workspaceCss = path.join(__dirname, '..', 'src/renderer/src/features/workspace');
const css = [
  ...fs.readdirSync(stylesDir).filter((name) => name.endsWith('.css')).map((name) => path.join(stylesDir, name)),
  ...fs.readdirSync(workspaceCss).filter((name) => name.endsWith('.css')).map((name) => path.join(workspaceCss, name))
].map((file) => fs.readFileSync(file, 'utf8')).join('\n');

test('user dock contains exactly three actions and no legacy menu', () => {
  const actions = app.match(/className="dock-actions">([\s\S]*?)<\/div>/);
  assert.ok(actions, 'dock actions should exist');
  assert.equal((actions[1].match(/<button\b/g) || []).length, 3);
  assert.doesNotMatch(app, /dock-account-menu|dock-menu-/);
  assert.doesNotMatch(css, /dock-account-menu|dock-menu-/);
});

test('sidebar navigation scrolls independently from the fixed user dock', () => {
  assert.ok(css.includes('height: 100%; min-height: 0; flex-direction: column;'));
  assert.ok(css.includes('.hr-sidebar > .sidebar-scroll-area'));
  assert.match(css, /\.hr-sidebar > \.sidebar-scroll-area \{[^}]*overflow-y: auto/s);
  assert.match(css, /\.sidebar-scroll-area\s*\{[^}]*overflow-y:\s*auto/s);
  assert.match(css, /\.hr-sidebar\s*>\s*\.sidebar-user-area\s*\{[^}]*margin-top:\s*auto/s);
  assert.match(css, /\.hr-user-dock\s*\{[^}]*height:\s*52px/s);
});
