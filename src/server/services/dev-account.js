'use strict';

const { randomBytes } = require('node:crypto');

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

function createDevAccountSeeder({
  process,
  path,
  fs,
  dataDir,
  REQUIRE_HTTPS,
  isDesktop,
  selectUserByEmail,
  insertUser,
  bcrypt,
  generateHandleFromEmail,
  selectUserById,
  markProfile,
  updatePasswordHash,
  selectPremiumPlanBySlug,
  db,
  logger = console
}) {
  function seedDevAccount() {
    const flag = String(process.env.HEARTH_DEV_ACCOUNT || '').toLowerCase();
    if (flag !== 'true' && flag !== '1') return false;

    const host = String(process.env.HOST || (isDesktop ? '127.0.0.1' : '')).trim().toLowerCase();
    const looksLikePublicDeployment =
      REQUIRE_HTTPS || String(process.env.CLIENT_ORIGIN || '').startsWith('https://');
    if (!LOOPBACK_HOSTS.has(host) || looksLikePublicDeployment) {
      logger.warn('HEARTH_DEV_ACCOUNT ignored: the account is created only for a local, non-public server.');
      return false;
    }

    const email = String(process.env.HEARTH_DEV_EMAIL || 'dev@hearth.local').trim().toLowerCase();
    const configuredPassword = process.env.HEARTH_DEV_PASSWORD || '';
    let user = selectUserByEmail.get(email);

    if (!user) {
      const password = configuredPassword || randomBytes(12).toString('base64url');
      const result = insertUser.run(
        email,
        generateHandleFromEmail('hearth@hearth.local'),
        bcrypt.hashSync(password, 12),
        '',
        1,
        0,
        null
      );
      user = selectUserById.get(result.lastInsertRowid);
      markProfile.run('Hearth', user.username, '0001', '', '#D97757', 0, 0, 'Hearth', user.username, user.id);
      user = selectUserById.get(user.id);

      if (configuredPassword) {
        logger.log('Dev account created.');
      } else {
        const credentialsFile = path.join(dataDir, 'dev-account.txt');
        fs.writeFileSync(credentialsFile, `email: ${email}\npassword: ${password}\n`, { mode: 0o600 });
        logger.log('Dev account created.');
      }
    } else if (configuredPassword && !bcrypt.compareSync(configuredPassword, user.password_hash || '')) {
      updatePasswordHash.run(bcrypt.hashSync(configuredPassword, 12), user.id);
      logger.log('Dev account password updated from HEARTH_DEV_PASSWORD.');
    }

    const developerHandle = /^hearth\d*$/.test(user.username) ? user.username : generateHandleFromEmail('hearth@hearth.local');
    const avatarPreset = Number.isInteger(user.avatar_preset) ? user.avatar_preset : 0;
    markProfile.run('Hearth', developerHandle, '0001', '', '#D97757', avatarPreset, avatarPreset, 'Hearth', developerHandle, user.id);
    user = selectUserById.get(user.id);
    db.prepare('UPDATE users SET is_developer = 1 WHERE id = ?').run(user.id);

    const premiumPreference = db.prepare('SELECT developer_premium_enabled FROM users WHERE id = ?').get(user.id);
    const plan = selectPremiumPlanBySlug.get('pulse-monthly');
    if (plan && premiumPreference?.developer_premium_enabled !== 0) {
      const hasDevSubscription = db
        .prepare("SELECT id FROM premium_subscriptions WHERE user_id = ? AND status = 'active' AND metadata LIKE '%\"dev\":true%'")
        .get(user.id);
      if (!hasDevSubscription) {
        db.prepare(`
          INSERT INTO premium_subscriptions (user_id, plan_id, status, started_at, renews_at, metadata)
          VALUES (?, ?, 'active', CURRENT_TIMESTAMP, DATETIME('now', '+100 years'), ?)
        `).run(user.id, plan.id, JSON.stringify({ dev: true }));
      }
    }
    return true;
  }

  return { seedDevAccount };
}

module.exports = { createDevAccountSeeder };
