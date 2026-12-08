'use strict';

const { URL } = require('node:url');

const TEMPLATES = {
  community: [
    { type: 'text', name: 'general', topic: 'Главный канал сообщества' },
    { type: 'text', name: 'announcements', topic: 'Важные объявления' }
  ],
  team: [
    { type: 'text', name: 'general', topic: 'Общий канал команды' },
    { type: 'text', name: 'planning', topic: 'Планы и задачи команды' }
  ],
  study: [
    { type: 'text', name: 'general', topic: 'Общение и вопросы' },
    { type: 'text', name: 'resources', topic: 'Полезные материалы и ссылки' }
  ],
  blank: [
    { type: 'text', name: 'general', topic: 'Первый канал пространства' }
  ]
};

function createServerCreationService(dependencies) {
  const {
    db, PERMISSIONS, insertServer, insertServerMember, insertRole,
    insertChannel, insertServerSettings, updateServerSettings
  } = dependencies;

  function invalid(message) {
    const error = new Error(message);
    error.statusCode = 400;
    throw error;
  }

  function safeUrl(value, label) {
    if (typeof value !== 'string' || value.length > 512) invalid(`${label} должен быть строкой не длиннее 512 символов.`);
    const trimmed = value.trim();
    if (!trimmed) return '';
    let parsed;
    try { parsed = new URL(trimmed); } catch { invalid(`${label} должен быть корректным HTTP- или HTTPS-адресом.`); }
    if (!['http:', 'https:'].includes(parsed.protocol)) invalid(`${label} должен использовать HTTP или HTTPS.`);
    return trimmed;
  }

  function createServer(ownerId, payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) invalid('Параметры пространства должны быть объектом.');
    if (typeof payload.name !== 'string') invalid('Название пространства должно быть текстом.');
    const name = payload.name.trim();
    if (name.length < 3 || name.length > 48) invalid('Название должно содержать от 3 до 48 символов.');
    if (payload.description !== undefined && typeof payload.description !== 'string') invalid('Описание должно быть текстом.');
    const description = (payload.description || '').trim();
    if (description.length > 240) invalid('Описание не может быть длиннее 240 символов.');
    const icon = safeUrl(payload.icon === undefined ? '' : payload.icon, 'Иконка');
    const banner = safeUrl(payload.banner_url === undefined ? '' : payload.banner_url, 'Баннер');
    const template = payload.template === undefined ? 'community' : payload.template;
    if (!Object.prototype.hasOwnProperty.call(TEMPLATES, template)) invalid('Выбран неизвестный шаблон пространства.');
    const notifications = payload.default_notifications === undefined ? 'all' : payload.default_notifications;
    if (!['all', 'mentions'].includes(notifications)) invalid('Некорректный режим уведомлений.');
    const verification = payload.verification_level === undefined ? 'low' : payload.verification_level;
    if (!['none', 'low', 'medium', 'high'].includes(verification)) invalid('Некорректный уровень проверки участников.');
    const includeVoice = payload.include_voice_channel === undefined ? true : payload.include_voice_channel;
    if (typeof includeVoice !== 'boolean') invalid('Настройка голосового канала должна быть логическим значением.');

    return db.transaction(() => {
      const result = insertServer.run(ownerId, name, icon, description);
      const serverId = Number(result.lastInsertRowid);
      insertServerMember.run(serverId, ownerId, 'owner', '');
      insertRole.run(serverId, 'Owner', '#D97757', '', 'none', 'default', 1000, PERMISSIONS.ADMIN, 0);
      insertRole.run(
        serverId, 'Community', '#78917D', '', 'none', 'default', 0,
        PERMISSIONS.VIEW_CHANNEL | PERMISSIONS.SEND_MESSAGES | PERMISSIONS.CONNECT_VOICE |
          PERMISSIONS.SPEAK_VOICE | PERMISSIONS.STREAM,
        1
      );
      insertServerSettings.run(serverId);

      let systemChannelId = null;
      TEMPLATES[template].forEach((channel, index) => {
        const created = insertChannel.run(serverId, channel.type, channel.name, channel.topic, index);
        if (systemChannelId === null) systemChannelId = Number(created.lastInsertRowid);
      });
      if (includeVoice) {
        const voiceName = template === 'team' ? 'standup' : template === 'study' ? 'study-room' : 'lounge';
        insertChannel.run(serverId, 'voice', voiceName, 'Голосовой канал пространства', TEMPLATES[template].length);
      }
      updateServerSettings.run(notifications, verification, systemChannelId, banner, '', serverId);
      return serverId;
    })();
  }

  return { createServer };
}

module.exports = { createServerCreationService };
