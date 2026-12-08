const { createDeveloperBootstrapService } = require('./developer-bootstrap');

function initializeDeveloperAccount({
  isDeveloperBootstrapCommand,
  isLocalDesktopDeveloperBootstrap,
  db,
  randomBytes,
  bcrypt,
  selectUserByEmail,
  insertUser,
  markProfile,
  selectUserById,
  generateHandleFromEmail,
  selectPremiumPlanBySlug,
  isValidEmail,
  configuredEmail,
  configuredPassword
}) {
  if (!isDeveloperBootstrapCommand && !isLocalDesktopDeveloperBootstrap) return;

  try {
    const bootstrap = createDeveloperBootstrapService({
      db, randomBytes, bcrypt, selectUserByEmail, insertUser, markProfile,
      selectUserById, generateHandleFromEmail, selectPremiumPlanBySlug,
      isValidEmail, configuredEmail, configuredPassword
    });
    if (isDeveloperBootstrapCommand) {
      const credentials = bootstrap.createDeveloperAccount();
      process.stdout.write(JSON.stringify(credentials, null, 2) + '\n');
      db.close();
      process.exit(0);
    }
    const existingDeveloper = db.prepare('SELECT id FROM users WHERE is_developer = 1 LIMIT 1').get();
    if (!existingDeveloper) {
      bootstrap.createDeveloperAccount();
      console.info('Created the local Hearth developer account.');
    }
  } catch (error) {
    if (isDeveloperBootstrapCommand) {
      console.error(error.message || 'Не удалось создать защищённую учётную запись разработчика.');
      db.close();
      process.exit(1);
    }
    console.error('Could not initialize the local Hearth developer account:', error.message);
  }
}

module.exports = { initializeDeveloperAccount };
