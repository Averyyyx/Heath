'use strict';

function createUserSettingsService({ db, insertUserSettings, selectUserSettings, selectUserById, updateUserSettings }) {
  const selectActiveSubscription = db.prepare(`
    SELECT id FROM premium_subscriptions
    WHERE user_id = ? AND status = 'active'
      AND (renews_at IS NULL OR renews_at > CURRENT_TIMESTAMP)
    LIMIT 1
  `);

  function getUserSettings(userId) {
    let settings = selectUserSettings.get(userId);
    if (!settings) {
      insertUserSettings.run(userId);
      settings = selectUserSettings.get(userId);
    }
    const user = selectUserById.get(userId);
    const badges = [];
    if (user?.is_developer) badges.push('dev');
    if (selectActiveSubscription.get(userId)) badges.push('premium');
    return {
      theme: settings.theme,
      accent: settings.accent,
      background_url: settings.background_url,
      reduce_motion: Boolean(settings.reduce_motion),
      badges
    };
  }

  function updateUserSettingsRecord(userId, payload) {
    const allowedThemes = ['light', 'dark', 'system'];
    const allowedAccents = ['hearth', 'graphite', 'sage', 'ocean', 'plum', 'sand', 'terracotta', 'violet', 'ember-gradient', 'coast-gradient'];
    const theme = allowedThemes.includes(payload.theme) ? payload.theme : 'system';
    const requestedAccent = allowedAccents.includes(payload.accent) ? payload.accent : 'hearth';
    const premiumAccents = ['graphite', 'sage', 'ocean', 'plum', 'sand', 'ember-gradient', 'coast-gradient'];
    if (premiumAccents.includes(requestedAccent) && !selectActiveSubscription.get(userId)) {
      const error = new Error('Эта палитра доступна в Hearth Plus.');
      error.statusCode = 403;
      throw error;
    }
    const accent = requestedAccent;
    const background = (payload.background_url || '').trim().slice(0, 512);
    const reduceMotion = payload.reduce_motion ? 1 : 0;
    const trustedBadges = JSON.stringify(getUserSettings(userId).badges);
    updateUserSettings.run(theme, accent, background, reduceMotion, trustedBadges, userId);
    return getUserSettings(userId);
  }

  return { getUserSettings, updateUserSettingsRecord };
}

module.exports = { createUserSettingsService };
