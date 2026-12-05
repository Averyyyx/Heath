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
  const ready = mainSource.indexOf('app.whenReady().then(() => startupService.start());');
  const wait = startupSource.indexOf('await serverService.waitForServer();');
  const positions = [
    mainSource.indexOf('const SERVER_PORT ='),
    mainSource.indexOf('const SERVER_URL ='),
    mainSource.indexOf('const serverService = createServerProcessService('),
    ready,
    startupSource.indexOf("app.setPath('userData', migrateLegacyUserData(", 0),
    startupSource.indexOf('createSplashWindow();'),
    startupSource.indexOf('const startupUpdateTask = checkForUpdates('),
    startupSource.indexOf('serverService.startServer();'),
    startupSource.indexOf('await serverService.waitForServer();'),
    startupSource.indexOf('serverService.markReady();'),
    startupSource.indexOf('      createWindow();')
  ];
  assert.ok(positions.every((position) => position >= 0), 'all startup stages must be present');
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b),
    'profile migration, splash, update check, server readiness and main window must run in order');
  assert.match(serviceSource, /createServerReadiness/);
  assert.match(serviceSource, /waitForServer,/);
});
