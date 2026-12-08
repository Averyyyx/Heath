'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..', '..');

test('silent NSIS updates preserve desktop and Start Menu shortcuts and relaunch the app', () => {
  const config = fs.readFileSync(path.join(root, 'electron-builder.yml'), 'utf8');
  assert.match(config, /createDesktopShortcut:\s*true/);
  assert.match(config, /createStartMenuShortcut:\s*true/);
  assert.match(config, /runAfterFinish:\s*true/);
  assert.match(config, /deleteAppDataOnUninstall:\s*false/);
});

test('automatic updater launches only the silent installer and never opens its wizard', () => {
  const installer = fs.readFileSync(path.join(__dirname, 'install.js'), 'utf8');
  assert.match(installer, /launchInstaller\(installerPath, \['--updated', '\/S', '--force-run'\]/);
  assert.match(installer, /windowsHide:\s*true/);
  assert.doesNotMatch(installer, /windowsHide:\s*false|fallbackLaunch|Открылся обычный установщик/);
});
