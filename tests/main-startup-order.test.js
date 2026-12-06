'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('Electron migrates user data, checks updates and waits for server readiness before the main window', () => {
  const mainDirectory = path.join(__dirname, '..', 'src', 'main');
  const mainSource = fs.readFileSync(path.join(mainDirectory, 'index.js'), 'utf8');
  const startupSource = fs.readFileSync(path.join(mainDirectory, 'startup.js'), 'utf8');
  const serviceSource = fs.readFileSync(path.join(mainDirectory, 'server-process.js'), 'utf8');

  const mainPositions = [
    mainSource.indexOf('const SERVER_PORT ='),
    mainSource.indexOf('const SERVER_URL ='),
    mainSource.indexOf('const serverService = createServerProcessService('),
    mainSource.indexOf('app.whenReady().then(() => startupService.start());')
  ];
  assert.ok(mainPositions.every((position) => position >= 0), 'main process must configure the server before registering startup');
  assert.deepEqual(mainPositions, [...mainPositions].sort((a, b) => a - b));

  const lockCheck = startupSource.indexOf('if (!gotSingleInstanceLock || app.isQuitting) return;');
  const migration = startupSource.indexOf("app.setPath('userData', migrateLegacyUserData(");
  assert.ok(lockCheck >= 0 && lockCheck < migration, 'the single-instance lock must be checked before profile migration');
  const activatePosition = startupSource.indexOf("app.on('activate'");
  assert.ok(activatePosition > startupSource.indexOf('      createWindow();'), 'window activation is registered only after successful startup');

  const startupPositions = [
    startupSource.indexOf("app.setPath('userData', migrateLegacyUserData("),
    startupSource.indexOf('createSplashWindow();'),
    startupSource.indexOf('const startupUpdateTask = Promise.resolve().then(() => checkForUpdates('),
    startupSource.indexOf('serverService.startServer();'),
    startupSource.indexOf('await serverService.waitForServer();'),
    startupSource.indexOf('serverService.markReady();'),
    startupSource.indexOf('      createWindow();')
  ];
  assert.ok(startupPositions.every((position) => position >= 0), 'all startup stages must be present');
  assert.deepEqual(startupPositions, [...startupPositions].sort((a, b) => a - b),
    'profile migration, splash, update check, server readiness and main window must run in order');
  assert.match(serviceSource, /createServerReadiness/);
  assert.match(serviceSource, /waitForServer,/);
});
