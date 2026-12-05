'use strict';

function createDeveloperPremiumService(dependencies) {
  const {
    db, selectDeveloperPremiumPreference, updateDeveloperPremiumPreference,
    selectDeveloperPremiumSubscription, insertDeveloperPremiumSubscription,
    cancelDeveloperPremiumSubscriptions, selectPremiumPlanBySlug
  } = dependencies;

  function getState(userId) {
    const preference = selectDeveloperPremiumPreference.get(userId);
    const subscription = selectDeveloperPremiumSubscription.get(userId);
    return { enabled: preference?.developer_premium_enabled !== 0, active: Boolean(subscription) };
  }

  function setEnabled(userId, enabled) {
    if (typeof enabled !== 'boolean') {
      const error = new Error('Параметр active должен быть логическим значением.');
      error.statusCode = 400;
      throw error;
    }
    const plan = enabled ? selectPremiumPlanBySlug.get('pulse-monthly') : null;
    if (enabled && !plan) {
      const error = new Error('План Hearth Plus не найден.');
      error.statusCode = 503;
      throw error;
    }
    db.transaction(() => {
      updateDeveloperPremiumPreference.run(enabled ? 1 : 0, userId);
      if (enabled) {
        if (!selectDeveloperPremiumSubscription.get(userId)) {
          insertDeveloperPremiumSubscription.run(userId, plan.id, JSON.stringify({ dev: true }));
        }
      } else {
        cancelDeveloperPremiumSubscriptions.run(userId);
      }
    })();
    return getState(userId);
  }

  return { getState, setEnabled };
}

module.exports = { createDeveloperPremiumService };
