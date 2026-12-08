'use strict';

function createDeveloperBootstrapService(dependencies) {
  const {
    db, randomBytes, bcrypt, selectUserByEmail, insertUser, markProfile,
    selectUserById, generateHandleFromEmail, selectPremiumPlanBySlug,
    isValidEmail, configuredEmail = '', configuredPassword = ''
  } = dependencies;

  function createDeveloperAccount() {
    return db.transaction(() => {
      const existingDeveloper = db.prepare('SELECT id FROM users WHERE is_developer = 1 LIMIT 1').get();
      if (existingDeveloper) {
        const error = new Error('Защищённая учётная запись разработчика уже существует.');
        error.statusCode = 409;
        throw error;
      }

      const email = configuredEmail || `dev-${randomBytes(8).toString('hex')}@hearth.invalid`;
      if (!isValidEmail(email)) {
        const error = new Error('HEARTH_DEVELOPER_EMAIL содержит некорректный адрес.');
        error.statusCode = 400;
        throw error;
      }
      if (selectUserByEmail.get(email)) {
        const error = new Error('Указанный адрес уже занят. Выберите другой HEARTH_DEVELOPER_EMAIL.');
        error.statusCode = 409;
        throw error;
      }

      const plan = selectPremiumPlanBySlug.get('pulse-monthly');
      if (!plan) {
        const error = new Error('План Hearth Plus не найден; учётная запись не создана.');
        error.statusCode = 503;
        throw error;
      }

      const password = configuredPassword || randomBytes(24).toString('base64url');
      const username = generateHandleFromEmail(email);
      const inserted = insertUser.run(email, username, bcrypt.hashSync(password, 12), '', 1, 0, null);
      const user = selectUserById.get(inserted.lastInsertRowid);
      if (!user) throw new Error('Не удалось прочитать созданную учётную запись.');
      markProfile.run('Hearth', username, '0001', '', '#D97757', 0, 0, 'Hearth', username, user.id);
      db.prepare('UPDATE users SET is_developer = 1, developer_premium_enabled = 1 WHERE id = ?').run(user.id);
      db.prepare(`
        INSERT INTO premium_subscriptions (user_id, plan_id, status, started_at, renews_at, metadata)
        VALUES (?, ?, 'active', CURRENT_TIMESTAMP, NULL, ?)
      `).run(user.id, plan.id, JSON.stringify({ dev: true }));
      const account = selectUserById.get(user.id);
      return { email, username: account.username, password };
    })();
  }

  return { createDeveloperAccount };
}

module.exports = { createDeveloperBootstrapService };
