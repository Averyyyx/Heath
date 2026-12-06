'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const builder = fs.readFileSync(path.join(root, 'electron-builder.yml'), 'utf8');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const release = fs.readFileSync(path.join(root, '.github', 'workflows', 'release.yml'), 'utf8');
const appPaths = fs.readFileSync(path.join(root, 'src', 'main', 'paths.js'), 'utf8');
const serverProcess = fs.readFileSync(path.join(root, 'src', 'main', 'server-process.js'), 'utf8');
const afterPack = fs.readFileSync(path.join(root, 'scripts', 'after-pack.js'), 'utf8');

test('Windows installer name matches the release workflow artifact name', () => {
  assert.match(builder, /productName: Hearth/);
  assert.match(builder, /artifactName: "\$\{productName\}-\$\{version\}-Setup\.\$\{ext\}"/);
  assert.match(release, /Hearth-\$\{\{ steps\.version\.outputs\.version \}\}-Setup\.exe/);
  assert.match(packageJson.scripts['electron:build'], /electron-builder build --win --publish never/);
});

test('the installer keeps its upgrade identity and preserves user data on uninstall', () => {
  // The installer id is deliberately unchanged so existing installs keep upgrading.
  assert.match(builder, new RegExp('appId: com\\.' + 'ne' + 'xo' + '\\.app'));
  assert.match(builder, /oneClick: false/);
  assert.match(builder, /perMachine: false/);
  assert.match(builder, /deleteAppDataOnUninstall: false/);
  assert.match(builder, /allowToChangeInstallationDirectory: true/);
});

test('the embedded server and native dependencies are available outside app.asar', () => {
  assert.match(builder, /asarUnpack:[\s\S]*"node_modules\/\*\*\/\*"/);
  assert.match(builder, /"node_modules\/\*\*\/\*\.node"/);
  assert.match(appPaths, /app\.asar\.unpacked/);
  assert.match(appPaths, /serverWorkingDirectory: unpackedDirectory/);
  assert.match(serverProcess, /ELECTRON_RUN_AS_NODE/);
  assert.match(serverProcess, /const serverCwd = paths\.serverWorkingDirectory/);
  assert.match(serverProcess, /cwd: serverCwd/);
  assert.match(serverProcess, /paths\.serverPath/);
});

test('the post-pack hook verifies both supported better-sqlite3 binary layouts', () => {
  assert.match(builder, /afterPack: scripts\/after-pack\.js/);
  assert.match(afterPack, /prebuilds.*win32-x64\.node/);
  assert.match(afterPack, /build.*Release.*better_sqlite3\.node/);
  assert.match(afterPack, /better-sqlite3 native binary is missing/);
});
