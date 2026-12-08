'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
const secretsPath = path.join(appData, 'Hearth', 'secrets.json');

let secrets;
try {
  secrets = JSON.parse(fs.readFileSync(secretsPath, 'utf8'));
} catch {
  console.error('Локальные данные Hearth не найдены. Сначала запустите desktop-версию из исходников.');
  process.exitCode = 1;
}

if (secrets) {
  if (typeof secrets.DEVELOPER_EMAIL !== 'string' ||
      typeof secrets.DEVELOPER_PASSWORD !== 'string' ||
      secrets.DEVELOPER_PASSWORD.length < 32) {
    console.error('Developer-аккаунт ещё не создан. Запустите Hearth из исходников и повторите команду.');
    process.exitCode = 1;
  } else {
    process.stdout.write(`Email: ${secrets.DEVELOPER_EMAIL}\nPassword: ${secrets.DEVELOPER_PASSWORD}\n`);
  }
}
