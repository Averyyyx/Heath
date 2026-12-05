'use strict';

function createStartupService(dependencies) {
  const {
    app, fs, path, process, logger, migrateLegacyUserData, setupLogging,
    ensureDesktopShortcut, setupIPCHandlers, createSplashWindow, checkForUpdates,
    serverService, createTray, createWindow, getSplashWindow, getMainWindow,
    createStartupErrorWindow, BrowserWindow, serverUrl, gotSingleInstanceLock,
    state, setInterval, setTimeout
  } = dependencies;

  async function start() {
    // Profile migration must be guarded too: a filesystem failure here otherwise
    // rejects app startup before the dedicated error window can be shown.
    try {
      app.setPath('userData', migrateLegacyUserData({
        appDataPath: app.getPath('appData'), fs, path, logger
      }));
    } catch (error) {
      logger.error('=== Hearth Failed to Migrate User Data ===');
      logger.error('Error:', error);
      logger.error('Error message:', error.message);
      logger.error('Error stack:', error.stack);
      if (gotSingleInstanceLock) {
        createStartupErrorWindow({ BrowserWindow, app, serverUrl, error, setTimeout });
      }
      return;
    }

    if (!gotSingleInstanceLock) return;

    try {
      // Register hearth:// for message links.
      try {
        app.setAsDefaultProtocolClient('hearth');
      } catch (error) {
        logger.warn('Не удалось зарегистрировать hearth://:', error.message);
      }

      const startupDeepLink = process.argv.find((argument) => argument.startsWith('hearth://'));
      if (startupDeepLink) dependencies.dispatchDeepLink(startupDeepLink);

      setupLogging({ app, fs, path, console: logger, process });
      ensureDesktopShortcut();
      setupIPCHandlers();

      logger.log('=== Hearth Electron App Starting ===');
      logger.log('App path:', app.getAppPath());
      logger.log('User data:', app.getPath('userData'));
      logger.log('Is packaged:', app.isPackaged);
      logger.log('Node version:', process.version);
      logger.log('Platform:', process.platform);
      logger.log('Server URL:', serverUrl);
      logger.log('Server Port:', dependencies.serverPort);

      createSplashWindow();
      const startupUpdateTask = checkForUpdates({ interactive: false, startup: true });

      logger.log('Starting embedded server...');
      const splashWindow = getSplashWindow();
      if (splashWindow) splashWindow.webContents.send('loading-status', 'Запуск сервера...');
      serverService.startServer();

      logger.log('Waiting for server to be ready...');
      if (splashWindow) splashWindow.webContents.send('loading-status', 'Ожидание сервера...');
      await serverService.waitForServer();
      serverService.markReady();
      logger.log('Server is ready!');

      const startupUpdateResult = await startupUpdateTask;
      if (startupUpdateResult?.status === 'installing' || app.isQuitting) return;

      createTray();
      logger.log('Creating main window...');
      const currentSplash = getSplashWindow();
      if (currentSplash) currentSplash.webContents.send('loading-status', 'Загрузка интерфейса...');
      createWindow();

      const mainWindow = getMainWindow();
      mainWindow.once('ready-to-show', () => {
        logger.log('Main window ready, closing splash...');
        const splash = getSplashWindow();
        if (splash) splash.close();
        if (!state.backgroundUpdateTimer && app.isPackaged) {
          state.backgroundUpdateTimer = setInterval(() => {
            void checkForUpdates({ interactive: false, startup: false });
          }, 6 * 60 * 60 * 1000);
          state.backgroundUpdateTimer.unref?.();
        }
      });

      logger.log('=== Hearth Started Successfully ===');
    } catch (error) {
      logger.error('=== Hearth Failed to Start ===');
      logger.error('Error:', error);
      logger.error('Error message:', error.message);
      logger.error('Error stack:', error.stack);
      createStartupErrorWindow({ BrowserWindow, app, serverUrl, error, setTimeout });
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  }

  return { start };
}

module.exports = { createStartupService };
