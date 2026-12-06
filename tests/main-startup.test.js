'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createStartupService } = require('../src/main/startup');

function setup(overrides = {}) {
  const calls = [];
  const handlers = {};
  const splash = { webContents: { send: (...args) => calls.push(['splash-status', ...args]) }, close: () => calls.push(['splash-close']) };
  const mainWindow = new EventEmitter();
  let interval;
  const serverService = {
    startServer: () => calls.push(['server-start']),
    waitForServer: async () => calls.push(['server-ready-wait']),
    markReady: () => calls.push(['server-mark-ready']),
    stop: () => calls.push(['server-stop'])
  };
  const app = {
    isPackaged: true, isQuitting: false,
    setPath: (...args) => calls.push(['set-path', ...args]),
    getPath: (name) => name === 'appData' ? '/appdata' : '/userdata',
    setAsDefaultProtocolClient: (scheme) => calls.push(['protocol', scheme]),
    getAppPath: () => '/app',
    on: (name, callback) => { handlers[name] = callback; }
  };
  const service = createStartupService({
    app, fs: {}, path: {}, process: { argv: ['app', 'hearth://message/1'], version: 'v1', platform: 'win32' },
    logger: { log: (...args) => calls.push(['log', ...args]), warn: (...args) => calls.push(['warn', ...args]), error: (...args) => calls.push(['error', ...args]) },
    migrateLegacyUserData: ({ appDataPath }) => { calls.push(['migrate', appDataPath]); return '/userdata'; },
    setupLogging: () => calls.push(['logging']),
    ensureDesktopShortcut: () => calls.push(['shortcut']),
    setupIPCHandlers: () => calls.push(['ipc']),
    createSplashWindow: () => calls.push(['splash']),
    checkForUpdates: async ({ startup }) => { calls.push(['update', startup]); return { status: 'available' }; },
    serverService,
    createTray: () => calls.push(['tray']),
    createWindow: () => calls.push(['window']),
    getSplashWindow: () => splash,
    getMainWindow: () => mainWindow,
    createStartupErrorWindow: (args) => calls.push(['error-window', args.error.message]),
    BrowserWindow: { getAllWindows: () => [] },
    serverUrl: 'http://127.0.0.1:4000', serverPort: 4000, gotSingleInstanceLock: true,
    dispatchDeepLink: (url) => calls.push(['deep-link', url]),
    state: { backgroundUpdateTimer: null },
    setInterval: (callback, delay) => { interval = { callback, delay, unref: () => calls.push(['timer-unref']) }; return interval; },
    setTimeout: () => {},
    ...overrides
  });
  return { service, calls, handlers, app, mainWindow, splash, serverService, get interval() { return interval; } };
}

test('startup preserves migration, update, server readiness and window ordering', async () => {
  const fixture = setup();
  await fixture.service.start();
  const names = fixture.calls.map((call) => call[0]);
  const order = ['migrate', 'protocol', 'deep-link', 'logging', 'shortcut', 'ipc', 'splash', 'splash-status', 'server-start', 'server-ready-wait', 'server-mark-ready', 'tray', 'window'];
  let previous = -1;
  for (const name of order) {
    const next = names.indexOf(name);
    assert.ok(next > previous, `${name} must follow the previous startup stage`);
    previous = next;
  }
  // The startup update check runs in the background, so only require it before the main window opens.
  assert.ok(names.includes('update') && names.indexOf('update') < names.indexOf('window'));
  assert.ok(names.lastIndexOf('splash-status') > names.indexOf('server-start'));
  assert.equal(typeof fixture.handlers.activate, 'function');
  fixture.mainWindow.emit('ready-to-show');
  assert.ok(fixture.calls.some((call) => call[0] === 'splash-close'));
  assert.equal(fixture.interval.delay, 6 * 60 * 60 * 1000);
});

test('a secondary instance exits before touching the shared user profile', async () => {
  const fixture = setup({ gotSingleInstanceLock: false });
  await fixture.service.start();
  assert.deepEqual(fixture.calls, []);
  assert.equal(typeof fixture.handlers.activate, 'undefined');
});

test('startup failures stop the embedded server and do not register main-window activation', async () => {
  const fixture = setup({
    serverService: {
      startServer: () => { throw new Error('server failed'); },
      waitForServer: async () => {},
      markReady: () => {},
      stop: () => fixture.calls.push(['server-stop'])
    }
  });
  await fixture.service.start();
  assert.ok(fixture.calls.some((call) => call[0] === 'error-window' && call[1] === 'server failed'));
  assert.ok(fixture.calls.some((call) => call[0] === 'server-stop'));
  assert.ok(fixture.calls.some((call) => call[0] === 'splash-close'));
  assert.equal(typeof fixture.handlers.activate, 'undefined');
});


test('profile migration failures show the startup error window before services start', async () => {
  const fixture = setup({
    migrateLegacyUserData: () => { throw new Error('profile migration failed'); }
  });
  await fixture.service.start();
  assert.ok(fixture.calls.some((call) => call[0] === 'error-window' && call[1] === 'profile migration failed'));
  assert.equal(fixture.calls.some((call) => call[0] === 'server-start'), false);
  assert.equal(typeof fixture.handlers.activate, 'undefined');
});

test('profile migration is skipped entirely in a secondary instance', async () => {
  const fixture = setup({
    gotSingleInstanceLock: false,
    migrateLegacyUserData: () => { throw new Error('profile migration failed'); }
  });
  await fixture.service.start();
  assert.equal(fixture.calls.some((call) => call[0] === 'migrate'), false);
  assert.equal(fixture.calls.some((call) => call[0] === 'set-path'), false);
  assert.equal(fixture.calls.some((call) => call[0] === 'error-window'), false);
  assert.equal(fixture.calls.some((call) => call[0] === 'server-start'), false);
});


test('a failed background update check does not block the main window from starting', async () => {
  const fixture = setup({
    checkForUpdates: async () => { throw new Error('update service unavailable'); }
  });
  await fixture.service.start();
  assert.ok(fixture.calls.some((call) => call[0] === 'warn' && String(call[1]).includes('Startup update check failed')));
  assert.ok(fixture.calls.some((call) => call[0] === 'window'));
  assert.equal(fixture.calls.some((call) => call[0] === 'error-window'), false);
});

test('an installer handoff stops the embedded server and skips the main window', async () => {
  const fixture = setup({
    checkForUpdates: async () => ({ status: 'installing' })
  });
  await fixture.service.start();
  assert.ok(fixture.calls.some((call) => call[0] === 'server-stop'));
  assert.equal(fixture.calls.some((call) => call[0] === 'window'), false);
  assert.equal(typeof fixture.handlers.activate, 'undefined');
});


test('startup exits immediately when the primary instance is already quitting', async () => {
  const fixture = setup();
  fixture.app.isQuitting = true;
  await fixture.service.start();
  assert.deepEqual(fixture.calls, []);
  assert.equal(typeof fixture.handlers.activate, 'undefined');
});

test('startup stops after profile migration if the app begins quitting', async () => {
  const fixture = setup();
  fixture.app.getPath = (name) => {
    if (name === 'appData') fixture.app.isQuitting = true;
    return name === 'appData' ? '/appdata' : '/userdata';
  };
  await fixture.service.start();
  assert.ok(fixture.calls.some((call) => call[0] === 'migrate'));
  assert.ok(fixture.calls.some((call) => call[0] === 'set-path'));
  assert.equal(fixture.calls.some((call) => call[0] === 'logging'), false);
  assert.equal(fixture.calls.some((call) => call[0] === 'server-start'), false);
});

test('shutdown during server readiness does not open a startup error window', async () => {
  const fixture = setup();
  fixture.serverService.waitForServer = async () => {
    fixture.app.isQuitting = true;
    throw new Error('startup cancelled by quit');
  };
  await fixture.service.start();
  assert.ok(fixture.calls.some((call) => call[0] === 'server-stop'));
  assert.equal(fixture.calls.some((call) => call[0] === 'error-window'), false);
  assert.equal(typeof fixture.handlers.activate, 'undefined');
});
