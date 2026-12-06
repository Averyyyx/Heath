'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('Electron constructs the server service after its URL and waits for readiness before opening the main window', () => {
  const projectRoot = path.join(__dirname, '..');
  const mainSource = fs.readFileSync(path.join(projectRoot, 'index.js'), 'utf8');
  const serviceSource = fs.readFileSync(path.join(projectRoot, 'server-process.js'), 'utf8');

  const startupSource = fs.readFileSync(path.join(projectRoot, 'startup.js'), 'utf8');
  const positions = [
    mainSource.indexOf('const SERVER_PORT ='),
    mainSource.indexOf('const SERVER_URL ='),
    mainSource.indexOf("const { createServerProcessService } = require('./server-process');"),
    mainSource.indexOf('const serverService = createServerProcessService('),
    mainSource.indexOf('const gotSingleInstanceLock ='),
    mainSource.indexOf('app.whenReady().then(() => startupService.start());')
  ];
  assert.ok(positions.every((position) => position >= 0), 'all server startup stages must exist');
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b),
    'the server URL and service must exist before the startup coordinator runs');
  const lockCheck = startupSource.indexOf('if (!gotSingleInstanceLock || app.isQuitting) return;');
  const migration = startupSource.indexOf("app.setPath('userData', migrateLegacyUserData(");
  assert.ok(lockCheck >= 0 && lockCheck < migration, 'secondary instances must not migrate the shared profile');
  const activatePosition = startupSource.indexOf("app.on('activate'");
  assert.ok(activatePosition > startupSource.indexOf('      createWindow();'), 'activation is registered after the main window starts');
  const coordinator = [
    startupSource.indexOf('serverService.startServer();'),
    startupSource.indexOf('await serverService.waitForServer();'),
    startupSource.indexOf('createWindow();', startupSource.indexOf('await serverService.waitForServer();'))
  ];
  assert.ok(coordinator.every((position) => position >= 0), 'the coordinator must start the server, wait, then open the window');
  assert.deepEqual(coordinator, [...coordinator].sort((a, b) => a - b),
    'the main window opens only after server readiness');
  assert.match(serviceSource, /createServerReadiness/);
  assert.match(serviceSource, /waitForServer,/);
});
