'use strict';

function createDeveloperCredentialsService(dependencies) {
  const { db, randomBytes, bcrypt, selectUserById, updatePasswordHash, insertAdminAuditLog, fs, path, dataDir, configuredPassword = '' } = dependencies;

  function rotatePassword(userId) {
    if (configuredPassword) {
      const error = new Error('Пароль управляется переменной HEARTH_DEV_PASSWORD. Измените её в локальной конфигурации.');
      error.statusCode = 409;
      throw error;
    }
    const account = selectUserById.get(userId);
    if (!account || !account.is_developer) {
      const error = new Error('Защищённая учётная запись разработчика не найдена.');
      error.statusCode = 404;
      throw error;
    }
    const password = randomBytes(24).toString('base64url');
    db.transaction(() => {
      updatePasswordHash.run(bcrypt.hashSync(password, 12), userId);
      insertAdminAuditLog.run(userId, 'developer.password.rotate', userId, '');
    })();
    try {
      const credentialsFile = path.join(dataDir, 'dev-account.txt');
      fs.writeFileSync(credentialsFile, `email: ${account.email}\\npassword: ${password}\\n`, { mode: 0o600 });
      fs.chmodSync?.(credentialsFile, 0o600);
    } catch {
      // The new password is still returned once to the authenticated developer.
    }
    return { email: account.email, username: account.username, password };
  }

  return { rotatePassword };
}

module.exports = { createDeveloperCredentialsService };
