'use strict';

function createTrayService({
  app, Tray, BrowserWindow, ipcMain, screen, getMainWindow, checkForUpdates,
  createTrayImage, process, getNotificationCount, setNotificationCountState,
  trayMenuHtml, trayMenuPreload
}) {
  let tray = null;
  let trayMenuWindow = null;
  let trayMenuReady = false;
  let actionListenerRegistered = false;
  const MENU_WIDTH = 236;
  const MENU_HEIGHT = 204;

  function showMainWindow() {
    const mainWindow = getMainWindow();
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }

  function positionTrayMenu() {
    if (!trayMenuWindow || trayMenuWindow.isDestroyed() || !tray) return;
    const bounds = tray.getBounds();
    const display = screen.getDisplayNearestPoint({
      x: Math.round(bounds.x + bounds.width / 2),
      y: Math.round(bounds.y + bounds.height / 2)
    });
    const area = display.workArea;
    let x = Math.round(bounds.x + bounds.width - MENU_WIDTH);
    let y = Math.round(bounds.y - MENU_HEIGHT - 8);
    x = Math.max(area.x + 8, Math.min(x, area.x + area.width - MENU_WIDTH - 8));
    if (y < area.y + 8) y = Math.round(bounds.y + bounds.height + 8);
    y = Math.max(area.y + 8, Math.min(y, area.y + area.height - MENU_HEIGHT - 8));
    trayMenuWindow.setBounds({ x, y, width: MENU_WIDTH, height: MENU_HEIGHT });
  }

  function showTrayMenu() {
    if (!trayMenuWindow || trayMenuWindow.isDestroyed()) {
      trayMenuReady = false;
      trayMenuWindow = new BrowserWindow({
        width: MENU_WIDTH,
        height: MENU_HEIGHT,
        show: false,
        frame: false,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        backgroundColor: '#211e1b',
        webPreferences: {
          preload: trayMenuPreload,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true
        }
      });
      trayMenuWindow.on('blur', () => {
        if (trayMenuWindow && !trayMenuWindow.isDestroyed()) trayMenuWindow.hide();
      });
      trayMenuWindow.on('closed', () => {
        trayMenuWindow = null;
        trayMenuReady = false;
      });
      trayMenuWindow.loadFile(trayMenuHtml).then(() => {
        trayMenuReady = true;
        positionTrayMenu();
        trayMenuWindow?.show();
        trayMenuWindow?.focus();
      }).catch((error) => {
        console.error('Could not open Hearth tray menu:', error);
        trayMenuWindow?.close();
      });
      return;
    }
    if (!trayMenuReady) return;
    positionTrayMenu();
    trayMenuWindow.show();
    trayMenuWindow.focus();
  }

  function handleTrayAction(event, action) {
    if (!trayMenuWindow || event.sender !== trayMenuWindow.webContents) return;
    trayMenuWindow.hide();
    switch (action) {
      case 'open':
      case 'about':
        showMainWindow();
        break;
      case 'updates':
        showMainWindow();
        void checkForUpdates({ interactive: true });
        break;
      case 'quit':
        app.isQuitting = true;
        app.quit();
        break;
      default:
        break;
    }
  }

  function createTray() {
    if (tray) return;
    tray = new Tray(createTrayImage(getNotificationCount()));
    tray.setToolTip('Hearth');
    tray.on('click', () => {
      const mainWindow = getMainWindow();
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isVisible()) mainWindow.hide();
      else showMainWindow();
    });
    tray.on('double-click', showMainWindow);
    tray.on('right-click', showTrayMenu);
    if (!actionListenerRegistered) {
      ipcMain.on('hearth:tray-action', handleTrayAction);
      actionListenerRegistered = true;
    }
  }

  function updateTrayIcon() {
    if (!tray) return;
    const count = getNotificationCount();
    tray.setImage(createTrayImage(count));
    tray.setToolTip(count > 0 ? 'Hearth · ' + count + ' уведомлений' : 'Hearth');
  }

  function setNotificationCount(count) {
    const safeCount = Number.isFinite(Number(count)) ? Math.max(0, Math.floor(Number(count))) : 0;
    const boundedCount = Math.min(safeCount, 9);
    setNotificationCountState(boundedCount);
    updateTrayIcon();

    const mainWindow = getMainWindow();
    if (mainWindow && !mainWindow.isDestroyed() && process.platform === 'win32') {
      mainWindow.setOverlayIcon(
        createTrayImage(boundedCount),
        boundedCount > 0 ? boundedCount + ' непрочитанных уведомлений' : ''
      );
    }
  }

  return { createTray, showTrayMenu, updateTrayIcon, setNotificationCount };
}

module.exports = { createTrayService };
