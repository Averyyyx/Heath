'use strict';

function createDeveloperCredentialsService(dependencies) {
  const {
    db, randomBytes, bcrypt, selectUserById, selectUserByEmail,
    updatePasswordHash, updateUserEmail, insertAdminAuditLog,
    isValidEmail, configuredPassword = ''
  } = dependencies;

  function requireCurrentPassword(userId, currentPassword) {
    const account = selectUserById.get(userId);
    if (!account || !account.is_developer) {
      const error = new Error('Защищённая учётная запись разработчика не найдена.');
      error.statusCode = 404;
      throw error;
    }
    if (configuredPassword) {
      const error = new Error('Пароль управляется переменной окружения. Измените конфигурацию и выполните перезапуск.');
      error.statusCode = 409;
      throw error;
    }
    if (typeof currentPassword !== 'string' || !account.password_hash ||
        !bcrypt.compareSync(currentPassword, account.password_hash)) {
      const error = new Error('Текущий пароль не подходит.');
      error.statusCode = 403;
      throw error;
    }
    return account;
  }

  function rotatePassword(userId, currentPassword) {
    const account = requireCurrentPassword(userId, currentPassword);
    const password = randomBytes(24).toString('base64url');
    db.transaction(() => {
      updatePasswordHash.run(bcrypt.hashSync(password, 12), userId);
      insertAdminAuditLog.run(userId, 'developer.password.rotate', userId, '');
    })();
    return { email: account.email, username: account.username, password };
  }

  function changeEmail(userId, currentPassword, requestedEmail) {
    const account = requireCurrentPassword(userId, currentPassword);
    const email = typeof requestedEmail === 'string' ? requestedEmail.trim().toLowerCase() : '';
    if (!isValidEmail(email)) {
      const error = new Error('Укажите корректный email.');
      error.statusCode = 400;
      throw error;
    }
    const existing = selectUserByEmail.get(email);
    if (existing && existing.id !== userId) {
      const error = new Error('Этот email уже используется другой учётной записью.');
      error.statusCode = 409;
      throw error;
    }
    if (email === account.email) return { email: account.email };
    try {
      db.transaction(() => {
        updateUserEmail.run(email, userId);
        insertAdminAuditLog.run(userId, 'developer.email.change', userId, email);
      })();
    } catch (error) {
      if (String(error.message || '').includes('UNIQUE')) {
        const conflict = new Error('Этот email уже используется другой учётной записью.');
        conflict.statusCode = 409;
        throw conflict;
      }
      throw error;
    }
    return { email };
  }

  return { rotatePassword, changeEmail };
}

module.exports = { createDeveloperCredentialsService };
