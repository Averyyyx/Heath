'use strict';

function createUpdateInstaller({ app, spawn, dialog, getMainWindow, sendUpdateStatus, stopServer = async () => ({ stopped: true }), updateState = null }) {
  function launchInstaller(installerPath, args, options) {
    return new Promise((resolve) => {
      let child;
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };

      try {
        child = spawn(installerPath, args, options);
      } catch (error) {
        finish({ started: false, error });
        return;
      }

      child.once('spawn', () => finish({ started: true }));
      child.once('error', (error) => finish({ started: false, error }));
    });
  }

  async function stopEmbeddedServer() {
    sendUpdateStatus('stopping-server', 'Завершаем Hearth перед установкой…');
    try {
      const result = await stopServer();
      if (result?.stopped === false) {
        throw new Error('Встроенный сервер не завершился. Установка отменена, чтобы не повредить файлы Hearth.');
      }
      return true;
    } catch (error) {
      const message = error.message || 'Не удалось безопасно завершить встроенный сервер.';
      sendUpdateStatus('error', message);
      return false;
    }
  }

  function recordLaunchAttempt(installerPath, version) {
    try {
      updateState?.markLaunching({ version, installerPath });
      return true;
    } catch (error) {
      const message = 'Не удалось сохранить состояние обновления. Установка не запускалась.';
      console.error(message, error);
      sendUpdateStatus('error', message, version);
      return false;
    }
  }

  function recordLaunchFailure(code) {
    try {
      updateState?.markFailed(code);
    } catch (error) {
      console.error('Could not persist update failure state:', error);
    }
  }

  function quitAfterStoppedServer(message) {
    try {
      dialog.showErrorBox('Не удалось установить обновление Hearth', message);
    } catch {
      sendUpdateStatus('error', message);
    }
    app.isQuitting = true;
    app.quit();
  }

  async function launchAfterShutdown(installerPath, version) {
    const stopped = await stopEmbeddedServer();
    if (!stopped) return { status: 'error', version, message: 'Установка отменена: сервер Hearth ещё работает.' };

    if (!recordLaunchAttempt(installerPath, version)) {
      const message = 'Установка отменена: не удалось записать журнал обновления. Hearth будет закрыт; запустите его снова и повторите попытку.';
      quitAfterStoppedServer(message);
      return { status: 'error', version, message };
    }
    sendUpdateStatus('installing', `Устанавливаем Hearth ${version}…`, version);
    const options = { detached: true, stdio: 'ignore', windowsHide: true };
    const silentLaunch = await launchInstaller(installerPath, ['/S', '--updated'], options);
    if (silentLaunch.started) {
      app.isQuitting = true;
      app.quit();
      return { status: 'installing', version, message: 'Установка обновления запущена.' };
    }

    console.warn('Silent update install failed:', silentLaunch.error?.message || 'spawn failed');
    recordLaunchFailure('quiet-launch-failed');
    sendUpdateStatus('install-fallback', 'Тихая установка не удалась. Откроется обычный установщик.', version);
    if (!recordLaunchAttempt(installerPath, version)) {
      const message = 'Не удалось сохранить состояние обычной установки. Hearth будет закрыт; запустите его снова и повторите попытку.';
      quitAfterStoppedServer(message);
      return { status: 'error', version, message };
    }
    const fallbackLaunch = await launchInstaller(installerPath, [], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false
    });
    if (fallbackLaunch.started) {
      app.isQuitting = true;
      app.quit();
      return { status: 'installing', version, message: 'Открылся обычный установщик.' };
    }

    recordLaunchFailure('visible-launch-failed');
    const message = 'Не удалось запустить установщик. Hearth будет закрыт; запустите его снова и установите обновление вручную.';
    sendUpdateStatus('error', message, version);
    quitAfterStoppedServer(message);
    return { status: 'error', version, message };
  }

  async function installUpdate(installerPath, version, { silent = false } = {}) {
    if (silent) return launchAfterShutdown(installerPath, version);

    const mainWindow = getMainWindow();
    const choice = await dialog.showMessageBox(
      mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
      {
        type: 'info',
        title: 'Обновление Hearth',
        message: `Доступна новая версия Hearth ${version}`,
        detail: 'Обновление скачано и проверено. Hearth закроется на время установки.',
        buttons: ['Установить сейчас', 'Позже'],
        defaultId: 0,
        cancelId: 1,
        noLink: true
      }
    );
    if (choice.response !== 0) {
      return {
        status: 'downloaded',
        version,
        message: `Обновление ${version} готово к установке. Можно вернуться к нему позже.`
      };
    }
    return launchAfterShutdown(installerPath, version);
  }

  return { installUpdate };
}

module.exports = { createUpdateInstaller };
