'use strict';

function createSecretsService({ app, fs, path, crypto, process }) {
  function isDevAccountEnabled() {
    // The developer account exists only when running from source.
    if (app.isPackaged) return false;
    const flag = String(process.env.HEARTH_DEV_ACCOUNT || '').toLowerCase();
    return flag !== 'false' && flag !== '0';
  }

  function getOrCreateSecrets() {
    const secretsFile = path.join(app.getPath('userData'), 'secrets.json');
    let secrets = {};
    try {
      secrets = JSON.parse(fs.readFileSync(secretsFile, 'utf8'));
    } catch {
      secrets = {};
    }

    let changed = false;
    for (const key of ['SESSION_SECRET', 'JWT_SECRET']) {
      if (typeof secrets[key] !== 'string' || secrets[key].length < 32) {
        secrets[key] = crypto.randomBytes(48).toString('hex');
        changed = true;
      }
    }

    if (isDevAccountEnabled()) {
      if (typeof secrets.DEVELOPER_PASSWORD !== 'string' || secrets.DEVELOPER_PASSWORD.length < 32) {
        secrets.DEVELOPER_PASSWORD = crypto.randomBytes(32).toString('base64url');
        changed = true;
      }
      const developerEmail = String(process.env.HEARTH_DEVELOPER_EMAIL || 'dev@hearth.private').trim().toLowerCase();
      if (secrets.DEVELOPER_EMAIL !== developerEmail) {
        secrets.DEVELOPER_EMAIL = developerEmail;
        changed = true;
      }
    }

    if (changed) {
      fs.mkdirSync(path.dirname(secretsFile), { recursive: true });
      fs.writeFileSync(secretsFile, JSON.stringify(secrets), { mode: 0o600 });
    }
    return secrets;
  }

  return { isDevAccountEnabled, getOrCreateSecrets };
}

module.exports = { createSecretsService };
