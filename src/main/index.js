const { app, BrowserWindow, shell, Tray, nativeImage, ipcMain, nativeTheme, Notification, screen } = require('electron');
const path = require('path');
const http = require('http');
const fs = require('fs');
const crypto = require('crypto');
const { compareReleaseVersions } = require('./lib/version');
const { parseHearthDeepLink } = require('./lib/deeplink');
const brand = require('../shared/brand');
const { migrateLegacyUserData } = require('./legacy-migration');

// Windows связывает иконку окна и ярлык с этим ID. Задаём до app.whenReady(),
// иначе Windows может закрепить процесс под общим значком Electron.
if (process.platform === 'win32') app.setAppUserModelId('com.nexo.app');
app.setName(brand.name);


let mainWindow = null;
let splashWindow = null;
const startupState = { backgroundUpdateTimer: null };
let pendingUpdateNotice = null;
let queuedDeepLink = null;
let notificationCount = 0;
const SERVER_PORT = process.env.PORT || 4000;

// ВАЖНО: Electron должен всегда использовать локальный сервер
// Используем 127.0.0.1 для стабильности
const SERVER_URL = `http://127.0.0.1:${SERVER_PORT}`;

const { createApplicationPaths } = require('./paths');
const appPaths = createApplicationPaths({ app, path, process, mainDirectory: __dirname });
const { createSecretsService } = require('./secrets');
const { isDevAccountEnabled, getOrCreateSecrets } = createSecretsService({ app, fs, path, crypto, process });
const { createServerProcessService } = require('./server-process');
const serverService = createServerProcessService({
  app,
  path,
  fs,
  fork: require('child_process').fork,
  http,
  process,
  paths: appPaths,
  serverPort: SERVER_PORT,
  serverUrl: SERVER_URL,
  getOrCreateSecrets,
  isDevAccountEnabled
});

const { setupLogging } = require('./lib/logging');

const { createDialogService } = require('./windows/dialog-window');
const dialogService = createDialogService({ BrowserWindow, ipcMain, getMainWindow: () => mainWindow, dialogHtml: appPaths.dialogHtml, dialogPreload: appPaths.dialogPreload });

const { createUpdaterPreferences } = require('./updater/preferences');
const { createUpdateDownloader } = require('./updater/download');
const { createUpdateState } = require('./updater/state');
const { createUpdateInstaller } = require('./updater/install');
const { createUpdaterService } = require('./updater');
const { createDeepLinkService } = require('./deeplink');
const { createSplashWindow: buildSplashWindow } = require('./windows/splash-window');
const { createMainWindow: buildMainWindow } = require('./windows/main-window');
const { createStartupErrorWindow } = require('./windows/error-window');
const { createIpcService } = require('./ipc');
const { createTrayService } = require('./tray');
const { createIconService } = require('./lib/icons');
const {
  getIconsDir,
  getDesktopIconPath,
  getIconPath,
  ensureDesktopShortcut,
  getTrayIconPath,
  createTrayImage,
  createTaskbarOverlay
} = createIconService({
  app,
  path,
  fs,
  nativeImage,
  shell,
  process,
  devResourcesDir: appPaths.resourcesDirectory,
  getNotificationCount: () => notificationCount
});

// IPC handlers (will be registered inside app.whenReady)
const deepLinkService = createDeepLinkService({
  parseDeepLink: parseHearthDeepLink,
  getMainWindow: () => mainWindow,
  serverUrl: SERVER_URL,
  getQueuedDeepLink: () => queuedDeepLink,
  setQueuedDeepLink: (value) => { queuedDeepLink = value; }
});
const { dispatchDeepLink } = deepLinkService;

const updaterState = { skipUpdateRequested: false };
let sendUpdaterStatus = () => {};
const updatePreferences = createUpdaterPreferences({ app, fs, path });
const updateState = createUpdateState({ app, fs, path, compareVersions: compareReleaseVersions });
const updateDownloader = createUpdateDownloader({
  app, brand, fs, path, crypto: require('crypto'), fetch,
  Readable: require('stream').Readable,
  Transform: require('stream').Transform,
  pipeline: require('stream/promises').pipeline,
  isSkipUpdateRequested: () => updaterState.skipUpdateRequested,
  sendUpdateStatus: (...args) => sendUpdaterStatus(...args)
});
const updateInstaller = createUpdateInstaller({
  app, spawn: require('child_process').spawn, showDialog: dialogService.showDialog, showError: dialogService.showError,
  getMainWindow: () => mainWindow,
  sendUpdateStatus: (...args) => sendUpdaterStatus(...args),
  stopServer: () => serverService.stop(),
  updateState
});
const updaterService = createUpdaterService({
  app, fetch, compareReleaseVersions, brand,
  preferences: updatePreferences,
  updateState,
  downloader: updateDownloader,
  installer: updateInstaller,
  getMainWindow: () => mainWindow,
  getSplashWindow: () => splashWindow,
  setPendingUpdateNotice: (value) => { pendingUpdateNotice = value; },
  state: updaterState
});
sendUpdaterStatus = updaterService.sendUpdateStatus;
const { checkForUpdates, getUpdatePreferences, setUpdatePreferences, skipUpdate } = updaterService;

const trayService = createTrayService({
  app, Tray, BrowserWindow, ipcMain, screen,
  getMainWindow: () => mainWindow,
  checkForUpdates,
  createTrayImage, createTaskbarOverlay,
  trayMenuHtml: appPaths.trayMenuHtml,
  trayMenuPreload: appPaths.trayMenuPreload,
  process,
  getNotificationCount: () => notificationCount,
  setNotificationCountState: (value) => { notificationCount = value; }
});
const { createTray, setNotificationCount } = trayService;

function createSplashWindow() {
  splashWindow = buildSplashWindow({
    BrowserWindow, nativeImage, process,
    getDesktopIconPath,
    preloadPath: appPaths.splashPreload,
    splashHtml: appPaths.splashHtml,
    app,
    onClosed: () => { splashWindow = null; }
  });
}

function createWindow() {
  mainWindow = buildMainWindow({
    BrowserWindow, nativeImage, process,
    getDesktopIconPath,
    preloadPath: appPaths.mainPreload,
    serverUrl: SERVER_URL,
    app, shell,
    dispatchDeepLink,
    getPendingUpdateNotice: () => pendingUpdateNotice,
    onClosed: () => { mainWindow = null; }
  });
}

const { setupIPCHandlers } = createIpcService({
  ipcMain, app,
  getMainWindow: () => mainWindow,
  setNotificationCount,
  Notification, getDesktopIconPath,
  dispatchDeepLink: (url) => dispatchDeepLink(url),
  checkForUpdates,
  getUpdatePreferences, setUpdatePreferences,
  shell, path, nativeTheme,
  skipUpdate
});

// Только один экземпляр: второй запуск иначе упёрся бы в занятый порт сервера (EADDRINUSE)
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    const deepLink = commandLine.find((argument) => argument.startsWith('hearth://'));
    if (deepLink) dispatchDeepLink(deepLink);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
  app.on('open-url', (event, url) => { event.preventDefault(); dispatchDeepLink(url); });
}

const { createStartupService } = require('./startup');
const startupService = createStartupService({
  app, fs, path, process, logger: console, migrateLegacyUserData, setupLogging,
  ensureDesktopShortcut, setupIPCHandlers, createSplashWindow, checkForUpdates,
  serverService, createTray, createWindow, getSplashWindow: () => splashWindow,
  getMainWindow: () => mainWindow, createStartupErrorWindow, BrowserWindow, dispatchDeepLink,
  serverUrl: SERVER_URL, serverPort: SERVER_PORT, gotSingleInstanceLock,
  state: startupState, setInterval, setTimeout
});

app.whenReady().then(() => startupService.start());

app.on('window-all-closed', () => {
  // Не закрываем приложение когда все окна закрыты - оно работает в фоне
  console.log('All windows closed, keeping app running in background');
});

let shutdownComplete = false;
let shutdownPromise = null;
app.on('before-quit', (event) => {
  // Keep Electron alive until the embedded server has actually exited. This is
  // especially important for Windows updates, where the installer replaces app files.
  if (shutdownComplete) return;

  event.preventDefault();
  app.isQuitting = true;
  if (!shutdownPromise) {
    shutdownPromise = serverService.stop()
      .catch((error) => {
        console.error('Failed to stop embedded server during shutdown:', error);
        return { stopped: false };
      })
      .then((result) => {
        if (result?.stopped === false) {
          // Do not release files while the child server may still be using them.
          // Keep the app alive so the user can retry or terminate it explicitly.
          app.isQuitting = false;
          shutdownPromise = null;
          void dialogService.showError(
            'Hearth не удалось безопасно закрыть',
            'Встроенный сервер всё ещё работает. Hearth оставлен открытым, чтобы избежать повреждения данных и файлов. Закройте зависший процесс и повторите выход.'
          );
          return;
        }
        shutdownComplete = true;
        app.quit();
      });
  }
});

if (process.defaultApp) {
  if (process.argv.length >= 2) {
    app.setAsDefaultProtocolClient('hearth', process.execPath, [path.resolve(process.argv[1])]);
  }
} else {
  app.setAsDefaultProtocolClient('hearth');
}