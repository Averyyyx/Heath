'use strict';

const { URL } = require('node:url');

function createServerSettingsService({ selectServerSettings, insertServerSettings, updateServerSettings, selectChannelById }) {
function getServerSettings(serverId) {
  let settings = selectServerSettings.get(serverId);
  if (!settings) {
    insertServerSettings.run(serverId);
    settings = selectServerSettings.get(serverId);
  }
  return {
    default_notifications: settings.default_notifications,
    verification_level: settings.verification_level,
    system_channel_id: settings.system_channel_id,
    banner_url: settings.banner_url,
    premium_theme: settings.premium_theme
  };
}

function updateServerSettingsRecord(serverId, payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    const error = new Error('Workspace settings must be provided as an object.');
    error.statusCode = 400;
    throw error;
  }
  const input = payload;
  const current = getServerSettings(serverId);
  const has = (key) => Object.prototype.hasOwnProperty.call(input, key);
  const invalid = (message) => {
    const error = new Error(message);
    error.statusCode = 400;
    throw error;
  };

  let notifications = current.default_notifications;
  if (has('default_notifications')) {
    if (!['all', 'mentions'].includes(input.default_notifications)) invalid('Invalid default notification setting.');
    notifications = input.default_notifications;
  }

  let verification = current.verification_level;
  if (has('verification_level')) {
    if (!['none', 'low', 'medium', 'high'].includes(input.verification_level)) invalid('Invalid verification level.');
    verification = input.verification_level;
  }

  let systemChannelId = current.system_channel_id;
  if (has('system_channel_id')) {
    if (input.system_channel_id === null || input.system_channel_id === '') {
      systemChannelId = null;
    } else {
      if (!Number.isSafeInteger(input.system_channel_id) || input.system_channel_id <= 0) {
        invalid('System channel must be a valid text channel.');
      }
      const channel = selectChannelById.get(input.system_channel_id);
      if (!channel || channel.server_id !== serverId || channel.type !== 'text') {
        invalid('System channel must be a text channel in this space.');
      }
      systemChannelId = channel.id;
    }
  }

  let banner = current.banner_url || '';
  if (has('banner_url')) {
    if (typeof input.banner_url !== 'string' || input.banner_url.length > 512) {
      invalid('Banner URL must be text of at most 512 characters.');
    }
    banner = input.banner_url.trim();
    if (banner) {
      let parsed;
      try { parsed = new URL(banner); } catch { invalid('Banner URL must be a valid HTTP or HTTPS URL.'); }
      if (!['http:', 'https:'].includes(parsed.protocol)) invalid('Banner URL must use HTTP or HTTPS.');
    }
  }

  let premiumTheme = current.premium_theme || '';
  if (has('premium_theme')) {
    if (typeof input.premium_theme !== 'string' || input.premium_theme.length > 120) {
      invalid('Premium theme must be text of at most 120 characters.');
    }
    premiumTheme = input.premium_theme.trim();
  }

  updateServerSettings.run(
    notifications,
    verification,
    systemChannelId,
    banner,
    premiumTheme,
    serverId
  );
  return getServerSettings(serverId);
}

  return { getServerSettings, updateServerSettingsRecord };
}

module.exports = { createServerSettingsService };
