'use strict';

function createUpdateInstaller({ app, spawn, dialog, getMainWindow, sendUpdateStatus }) {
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

  async function installUpdate(installerPath, version, { silent = false } = {}) {
    if (silent) {
      sendUpdateStatus('installing', `Устанавливаем Hearth ${version}…`, version);
      const options = {
        detached: true,
        stdio: 'ignore',
        windowsHide: true
      };
      const silentLaunch = await launchInstaller(installerPath, ['/S', '--updated'], options);
      if (silentLaunch.started) {
        app.isQuitting = true;
        app.quit();
        return { status: 'installing', version, message: 'Установка обновления запущена.' };
      }

      console.warn('Silent update install failed:', silentLaunch.error?.message || 'spawn failed');
      sendUpdateStatus('install-fallback', 'Тихая установка не удалась. Откроется обычный установщик.', version);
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

      const message = 'Не удалось запустить установщик. Попробуйте установить его вручную.';
      sendUpdateStatus('error', message, version);
      return { status: 'error', version, message };
    }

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
    return installUpdate(installerPath, version, { silent: true });
  }

  return { installUpdate };
}

module.exports = { createUpdateInstaller };
