'use strict';

function createStartupErrorWindow({ BrowserWindow, app, serverUrl, error, setTimeout: schedule }) {
  const safeMessage = String(error?.message || error)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const safeServerUrl = String(serverUrl)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const errorHtml = `
    <html>
      <head><title>Hearth Error</title></head>
      <body style="background: #1e1e1e; color: white; font-family: sans-serif; padding: 40px;">
        <h1 style="color: #ff6b6b;">Hearth Failed to Start</h1>
        <p><strong>Error:</strong> ${safeMessage}</p>
        <p><strong>Server URL:</strong> ${safeServerUrl}</p>
        <p><strong>Is Packaged:</strong> ${app.isPackaged}</p>
        <p>Please check the console logs for more details.</p>
        <p>The application will close in 10 seconds.</p>
      </body>
    </html>
  `;

  const errorWindow = new BrowserWindow({
    width: 600,
    height: 400,
    show: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  errorWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(errorHtml));
  schedule(() => app.quit(), 10000);
  return errorWindow;
}

module.exports = { createStartupErrorWindow };
