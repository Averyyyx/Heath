'use strict';

function parseVoiceIdentifiers(req, res) {
  const serverId = Number(req.params.serverId);
  const channelId = Number(req.params.channelId);
  if (!Number.isSafeInteger(serverId) || serverId <= 0 || !Number.isSafeInteger(channelId) || channelId <= 0) {
    res.status(400).json({ message: 'Некорректный голосовой канал.' });
    return null;
  }
  return { serverId, channelId };
}

function isObjectPayload(body) {
  return body === undefined || (body !== null && typeof body === 'object' && !Array.isArray(body));
}

function registerVoiceReadRoute(context) {
  const { app, ensureAuthenticated, ensureChannelAccess, hasPermission, PERMISSIONS, listVoiceParticipants } = context;
  app.get('/api/servers/:serverId/channels/:channelId/voice', ensureAuthenticated, (req, res) => {
    const ids = parseVoiceIdentifiers(req, res);
    if (!ids) return;
    try {
      const { channel, permissions } = ensureChannelAccess(ids.serverId, ids.channelId, req.user.id);
      if (channel.type !== 'voice') return res.status(400).json({ message: 'Канал не является голосовым.' });
      if (!hasPermission(permissions, PERMISSIONS.VIEW_CHANNEL)) return res.status(403).json({ message: 'Нет права просматривать этот голосовой канал.' });
      return res.json({
        participants: listVoiceParticipants(ids.channelId),
        canConnect: hasPermission(permissions, PERMISSIONS.VIEW_CHANNEL | PERMISSIONS.CONNECT_VOICE),
        canSpeak: hasPermission(permissions, PERMISSIONS.SPEAK_VOICE),
        canStream: hasPermission(permissions, PERMISSIONS.STREAM)
      });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message });
    }
  });
}

function registerVoiceJoinRoute(context) {
  const { app, ensureAuthenticated, ensureChannelAccess, hasPermission, PERMISSIONS, selectVoiceSessionByUser, countVoiceParticipants, upsertVoiceSession, broadcastVoiceState, listVoiceParticipants } = context;
  app.post('/api/servers/:serverId/channels/:channelId/voice/join', ensureAuthenticated, (req, res) => {
    const ids = parseVoiceIdentifiers(req, res);
    if (!ids) return;
    if (!isObjectPayload(req.body)) return res.status(400).json({ message: 'Некорректные настройки голосового подключения.' });
    const body = req.body || {};
    if (Object.prototype.hasOwnProperty.call(body, 'muted') && typeof body.muted !== 'boolean') return res.status(400).json({ message: 'Состояние микрофона должно быть логическим значением.' });
    if (Object.prototype.hasOwnProperty.call(body, 'deafened') && typeof body.deafened !== 'boolean') return res.status(400).json({ message: 'Состояние звука должно быть логическим значением.' });
    try {
      const { channel, permissions } = ensureChannelAccess(ids.serverId, ids.channelId, req.user.id);
      if (channel.type !== 'voice') return res.status(400).json({ message: 'Канал не является голосовым.' });
      if (!hasPermission(permissions, PERMISSIONS.VIEW_CHANNEL | PERMISSIONS.CONNECT_VOICE)) return res.status(403).json({ message: 'Нет права просматривать и подключаться к этому голосовому каналу.' });
      const currentSession = selectVoiceSessionByUser.get(req.user.id);
      if (currentSession && currentSession.channel_id !== ids.channelId) return res.status(409).json({ message: 'Вы уже подключены к другому голосовому каналу. Сначала выйдите из него.' });
      const participantCount = countVoiceParticipants.get(ids.channelId)?.count || 0;
      const userLimit = Number(channel.user_limit);
      if (!currentSession && Number.isSafeInteger(userLimit) && userLimit > 0 && participantCount >= userLimit) return res.status(409).json({ message: 'В голосовом канале нет свободных мест.' });
      const canSpeak = hasPermission(permissions, PERMISSIONS.SPEAK_VOICE);
      upsertVoiceSession.run(ids.serverId, ids.channelId, req.user.id, !canSpeak || body.muted === true ? 1 : 0, body.deafened === true ? 1 : 0);
      broadcastVoiceState(ids.channelId);
      return res.json({ participants: listVoiceParticipants(ids.channelId), canSpeak });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message });
    }
  });
}

function registerVoiceStateRoute(context) {
  const { app, ensureAuthenticated, ensureChannelAccess, hasPermission, PERMISSIONS, selectVoiceSessionByChannelAndUser, updateVoiceSessionState, broadcastVoiceState, listVoiceParticipants } = context;
  app.patch('/api/servers/:serverId/channels/:channelId/voice/state', ensureAuthenticated, (req, res) => {
    const ids = parseVoiceIdentifiers(req, res);
    if (!ids) return;
    if (!isObjectPayload(req.body)) return res.status(400).json({ message: 'Некорректные настройки голосового состояния.' });
    const body = req.body || {};
    const hasMuted = Object.prototype.hasOwnProperty.call(body, 'muted');
    const hasDeafened = Object.prototype.hasOwnProperty.call(body, 'deafened');
    if (!hasMuted && !hasDeafened) return res.status(400).json({ message: 'Не указано состояние для обновления.' });
    if (hasMuted && typeof body.muted !== 'boolean') return res.status(400).json({ message: 'Состояние микрофона должно быть логическим значением.' });
    if (hasDeafened && typeof body.deafened !== 'boolean') return res.status(400).json({ message: 'Состояние звука должно быть логическим значением.' });
    try {
      const { channel, permissions } = ensureChannelAccess(ids.serverId, ids.channelId, req.user.id);
      if (channel.type !== 'voice') return res.status(400).json({ message: 'Канал не является голосовым.' });
      if (!hasPermission(permissions, PERMISSIONS.VIEW_CHANNEL | PERMISSIONS.CONNECT_VOICE)) return res.status(403).json({ message: 'Нет доступа к этому голосовому каналу.' });
      const current = selectVoiceSessionByChannelAndUser.get(ids.channelId, req.user.id);
      if (!current) return res.status(409).json({ message: 'Вы не подключены к этому голосовому каналу.' });
      const canSpeak = hasPermission(permissions, PERMISSIONS.SPEAK_VOICE);
      if (hasMuted && body.muted === false && !canSpeak) return res.status(403).json({ message: 'У вас нет права говорить в этом канале.' });
      const muted = hasMuted ? body.muted : Boolean(current.muted) || !canSpeak;
      const deafened = hasDeafened ? body.deafened : Boolean(current.deafened);
      updateVoiceSessionState.run(muted ? 1 : 0, deafened ? 1 : 0, ids.channelId, req.user.id);
      broadcastVoiceState(ids.channelId);
      return res.json({ participants: listVoiceParticipants(ids.channelId) });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message });
    }
  });
}

function registerVoiceLeaveRoute(context) {
  const { app, ensureAuthenticated, ensureChannelAccess, selectVoiceSessionByChannelAndUser, deleteVoiceSession, io, getChannelRoom, broadcastVoiceState, listVoiceParticipants } = context;
  app.post('/api/servers/:serverId/channels/:channelId/voice/leave', ensureAuthenticated, (req, res) => {
    const ids = parseVoiceIdentifiers(req, res);
    if (!ids) return;
    try {
      const { channel } = ensureChannelAccess(ids.serverId, ids.channelId, req.user.id);
      if (channel.type !== 'voice') return res.status(400).json({ message: 'Канал не является голосовым.' });
      const current = selectVoiceSessionByChannelAndUser.get(ids.channelId, req.user.id);
      if (!current) return res.json({ participants: listVoiceParticipants(ids.channelId) });
      deleteVoiceSession.run(ids.channelId, req.user.id);
      io.to(getChannelRoom(ids.channelId)).emit('voice:left', { channelId: ids.channelId, userId: req.user.id });
      broadcastVoiceState(ids.channelId);
      return res.json({ participants: listVoiceParticipants(ids.channelId) });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message });
    }
  });
}

function register(context) {
  registerVoiceReadRoute(context);
  registerVoiceJoinRoute(context);
  registerVoiceStateRoute(context);
  registerVoiceLeaveRoute(context);
}

module.exports = { register };
