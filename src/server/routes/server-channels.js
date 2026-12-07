'use strict';

const { recordServerAuditEvent } = require('./server-audit');
const { beginIdempotencyRequest, completeIdempotencyRequest, releaseIdempotencyRequest } = require('../utils/idempotency');

function register(context) {
  const {
    PERMISSIONS, app, broadcastServerUpdate, db, deleteChannelData, deleteOverride, ensureAuthenticated, ensurePermission, insertChannelWithSettings,
    ensureServerMembership, friendActionLimiter, getChannelRoom, hasPermission, io, listChannelsForServer,
    path, removeFileSafe, reorderChannels, selectChannelById, selectRoleById, selectServerById, selectServerMember, updateChannelSettings,
    serializeChannel, serializeServerEntity, selectMemberRoles, selectDefaultRole, upsertOverride, uploadsDir
  } = context;

app.get('/api/servers/:serverId/channels', ensureAuthenticated, (req, res) => {
  const serverId = Number(req.params.serverId);
  if (!Number.isSafeInteger(serverId) || serverId <= 0) {
    return res.status(400).json({ message: 'Invalid server id.' });
  }
  try {
    const { server } = ensureServerMembership(serverId, req.user.id);
    const channels = serializeServerEntity(server, req.user.id).channels;
    return res.json({ channels });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message });
  }
});

app.post('/api/servers/:serverId/channels', ensureAuthenticated, (req, res) => {
  const serverId = Number(req.params.serverId);
  if (!Number.isSafeInteger(serverId) || serverId <= 0) {
    return res.status(400).json({ message: 'Invalid server id.' });
  }
  const payload = req.body || {};
  const { name, type = 'text', topic = '' } = payload;
  if (typeof name !== 'string' || !['text', 'voice', 'category'].includes(type)) {
    return res.status(400).json({ message: 'Provide a valid channel name and type.' });
  }
  if (typeof topic !== 'string' || topic.length > 240) {
    return res.status(400).json({ message: 'Channel topic must be text of at most 240 characters.' });
  }
  if (payload.slow_mode_seconds !== undefined &&
      (!Number.isSafeInteger(payload.slow_mode_seconds) || payload.slow_mode_seconds < 0 || payload.slow_mode_seconds > 21600)) {
    return res.status(400).json({ message: 'Slow mode must be an integer between 0 and 21600 seconds.' });
  }
  if (payload.is_nsfw !== undefined && typeof payload.is_nsfw !== 'boolean') {
    return res.status(400).json({ message: 'NSFW must be a boolean value.' });
  }
  if (payload.bitrate !== undefined &&
      (!Number.isSafeInteger(payload.bitrate) || payload.bitrate < 8000 || payload.bitrate > 384000)) {
    return res.status(400).json({ message: 'Voice bitrate must be between 8000 and 384000.' });
  }
  if (payload.user_limit !== undefined &&
      (!Number.isSafeInteger(payload.user_limit) || payload.user_limit < 0 || payload.user_limit > 99)) {
    return res.status(400).json({ message: 'Voice user limit must be between 0 and 99.' });
  }
  const allowedSoundscapes = ['', 'Aurora Pulse', 'Neon Drift', 'Forest Bloom', 'Retro Wave'];
  if (payload.soundscape !== undefined &&
      (typeof payload.soundscape !== 'string' || !allowedSoundscapes.includes(payload.soundscape))) {
    return res.status(400).json({ message: 'Unknown soundscape.' });
  }
  const normalizedType = type;
  const trimmedName = name.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  if (trimmedName.length < 3 || trimmedName.length > 32) {
    return res.status(400).json({ message: 'Channel name must be 3-32 characters.' });
  }
  const rawCategoryId = req.body?.category_id;
  const categoryId = rawCategoryId === undefined || rawCategoryId === null || rawCategoryId === ''
    ? null
    : Number(rawCategoryId);
  if (categoryId !== null && (!Number.isSafeInteger(categoryId) || categoryId <= 0)) {
    return res.status(400).json({ message: 'Invalid channel category.' });
  }
  if (normalizedType === 'category' && categoryId !== null) {
    return res.status(400).json({ message: 'Categories cannot be nested.' });
  }
  let claim = null;
  let created = false;
  try {
    ensurePermission(serverId, req.user.id, PERMISSIONS.MANAGE_CHANNELS);
    if (categoryId !== null) {
      const parent = selectChannelById.get(categoryId);
      if (!parent || parent.server_id !== serverId || parent.type !== 'category') {
        return res.status(400).json({ message: 'Category must belong to this space.' });
      }
    }
    claim = beginIdempotencyRequest(db, req.user.id, 'server.channel.create:' + serverId, payload.clientRequestId);
    if (claim.kind === 'invalid') return res.status(400).json({ message: 'Некорректный идентификатор запроса.' });
    if (claim.kind === 'pending') return res.status(409).json({ message: 'Создание канала уже выполняется. Повтори запрос с тем же идентификатором.' });
    if (claim.kind === 'replay') return res.status(claim.statusCode).json(claim.payload);
    const responsePayload = db.transaction(() => {
      const existingCount = listChannelsForServer.all(serverId).length;
      const slowMode = normalizedType === 'text' ? payload.slow_mode_seconds ?? 0 : 0;
      const isNsfw = normalizedType === 'text' && payload.is_nsfw ? 1 : 0;
      const bitrate = normalizedType === 'voice' ? payload.bitrate ?? 64000 : 64000;
      const userLimit = normalizedType === 'voice' ? payload.user_limit ?? 8 : 8;
      const soundscape = normalizedType === 'voice' ? payload.soundscape ?? '' : '';
      insertChannelWithSettings.run(
        serverId, normalizedType, trimmedName, topic.trim(), existingCount, categoryId,
        slowMode, isNsfw, bitrate, userLimit, soundscape
      );
      recordServerAuditEvent(db, { serverId, actorId: req.user.id, action: 'server.channel.created', targetType: 'channel', details: { name: trimmedName, type: normalizedType } });
      const server = selectServerById.get(serverId);
      const result = { server: serializeServerEntity(server, req.user.id) };
      completeIdempotencyRequest(db, claim, 201, result);
      return result;
    })();
    created = true;
    broadcastServerUpdate(serverId);
    return res.status(201).json(responsePayload);
  } catch (error) {
    if (!created) releaseIdempotencyRequest(db, claim);
    return res.status(error.statusCode || 500).json({ message: error.message });
  }
});

app.delete('/api/servers/:serverId/channels/:channelId', ensureAuthenticated, friendActionLimiter, async (req, res) => {
  const serverId = Number(req.params.serverId);
  const channelId = Number(req.params.channelId);
  if (!Number.isSafeInteger(serverId) || serverId <= 0 || !Number.isSafeInteger(channelId) || channelId <= 0) {
    return res.status(400).json({ message: 'Некорректный идентификатор канала.' });
  }
  const channel = selectChannelById.get(channelId);
  if (!channel || channel.server_id !== serverId) return res.status(404).json({ message: 'Канал не найден.' });
  try { ensurePermission(serverId, req.user.id, PERMISSIONS.MANAGE_CHANNELS); }
  catch (error) { return res.status(error.statusCode || 500).json({ message: error.message }); }
  try {
    const attachments = deleteChannelData(channelId, serverId);
    recordServerAuditEvent(db, { serverId, actorId: req.user.id, action: 'server.channel.deleted', targetType: 'channel', targetId: channelId, details: { name: channel.name } });
    await Promise.all(attachments.map((attachment) => removeFileSafe(path.join(uploadsDir, attachment.path))));
    io.to(getChannelRoom(channelId)).emit('channel:deleted', { serverId, channelId });
    broadcastServerUpdate(serverId);
    return res.json({ deleted: true, channelId });
  } catch (error) {
    console.error('Channel deletion failed:', error);
    return res.status(500).json({ message: 'Не удалось удалить канал.' });
  }
});

app.put('/api/servers/:serverId/channels/reorder', ensureAuthenticated, (req, res) => {
  const serverId = Number(req.params.serverId);
  if (!Number.isSafeInteger(serverId) || serverId <= 0) {
    return res.status(400).json({ message: 'Invalid server id.' });
  }
  const channelIds = req.body?.channelIds;
  if (!Array.isArray(channelIds) || channelIds.length > 500 ||
      channelIds.some((id) => !Number.isSafeInteger(id) || id <= 0) ||
      new Set(channelIds).size !== channelIds.length) {
    return res.status(400).json({ message: 'Provide a unique ordered list of valid channel ids.' });
  }
  try {
    ensurePermission(serverId, req.user.id, PERMISSIONS.MANAGE_CHANNELS);
    const channels = listChannelsForServer.all(serverId);
    const existingIds = channels.map((channel) => channel.id);
    if (existingIds.length !== channelIds.length ||
        existingIds.some((id) => !channelIds.includes(id))) {
      return res.status(400).json({ message: 'The order must include every channel in this space exactly once.' });
    }
    reorderChannels(serverId, channelIds);
    recordServerAuditEvent(db, { serverId, actorId: req.user.id, action: 'server.channels.reordered', targetType: 'channels', details: { count: channelIds.length } });
    broadcastServerUpdate(serverId);
    return res.json({ reordered: true, channelIds });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message });
  }
});

app.put('/api/servers/:serverId/channels/:channelId', ensureAuthenticated, (req, res) => {
  const serverId = Number(req.params.serverId);
  const channelId = Number(req.params.channelId);
  if (!Number.isSafeInteger(serverId) || serverId <= 0 || !Number.isSafeInteger(channelId) || channelId <= 0) {
    return res.status(400).json({ message: 'Invalid identifiers.' });
  }
  const channel = selectChannelById.get(channelId);
  if (!channel || channel.server_id !== serverId) {
    return res.status(404).json({ message: 'Channel not found.' });
  }
  try {
    ensurePermission(serverId, req.user.id, PERMISSIONS.MANAGE_CHANNELS);
    const payload = req.body || {};
    if (payload.name !== undefined && typeof payload.name !== 'string') {
      return res.status(400).json({ message: 'Channel name must be text.' });
    }
    if (payload.topic !== undefined && (typeof payload.topic !== 'string' || payload.topic.length > 240)) {
      return res.status(400).json({ message: 'Channel topic must be text of at most 240 characters.' });
    }
    if (payload.slow_mode_seconds !== undefined &&
        (!Number.isSafeInteger(payload.slow_mode_seconds) || payload.slow_mode_seconds < 0 || payload.slow_mode_seconds > 21600)) {
      return res.status(400).json({ message: 'Slow mode must be an integer between 0 and 21600 seconds.' });
    }
    if (payload.is_nsfw !== undefined && typeof payload.is_nsfw !== 'boolean') {
      return res.status(400).json({ message: 'NSFW must be a boolean value.' });
    }
    if (payload.bitrate !== undefined &&
        (!Number.isSafeInteger(payload.bitrate) || payload.bitrate < 8000 || payload.bitrate > 384000)) {
      return res.status(400).json({ message: 'Voice bitrate must be between 8000 and 384000.' });
    }
    if (payload.user_limit !== undefined &&
        (!Number.isSafeInteger(payload.user_limit) || payload.user_limit < 0 || payload.user_limit > 99)) {
      return res.status(400).json({ message: 'Voice user limit must be between 0 and 99.' });
    }
    const allowedSoundscapes = ['', 'Aurora Pulse', 'Neon Drift', 'Forest Bloom', 'Retro Wave'];
    if (payload.soundscape !== undefined &&
        (typeof payload.soundscape !== 'string' || payload.soundscape.length > 120 || (!allowedSoundscapes.includes(payload.soundscape) && payload.soundscape !== channel.soundscape))) {
      return res.status(400).json({ message: 'Unknown soundscape.' });
    }
    const slowMode = payload.slow_mode_seconds === undefined ? channel.slow_mode_seconds || 0 : payload.slow_mode_seconds;
    const isNsfw = payload.is_nsfw === undefined ? (channel.is_nsfw ? 1 : 0) : (payload.is_nsfw ? 1 : 0);
    const bitrate = channel.type === 'voice'
      ? (payload.bitrate === undefined ? channel.bitrate || 64000 : payload.bitrate)
      : channel.bitrate;
    const userLimit = channel.type === 'voice'
      ? (payload.user_limit === undefined ? channel.user_limit || 0 : payload.user_limit)
      : channel.user_limit;
    const soundscape = payload.soundscape === undefined ? channel.soundscape || '' : payload.soundscape;
    const topic = payload.topic === undefined ? channel.topic : payload.topic.trim();
    const rawCategoryId = payload.category_id;
    const categoryId = rawCategoryId === undefined
      ? (channel.category_id ?? null)
      : rawCategoryId === null || rawCategoryId === '' ? null : Number(rawCategoryId);
    if (categoryId !== null && (!Number.isSafeInteger(categoryId) || categoryId <= 0)) {
      return res.status(400).json({ message: 'Invalid channel category.' });
    }
    if (channel.type === 'category' && categoryId !== null) {
      return res.status(400).json({ message: 'Categories cannot be nested.' });
    }
    if (categoryId !== null) {
      const parent = selectChannelById.get(categoryId);
      if (!parent || parent.server_id !== serverId || parent.type !== 'category' || parent.id === channelId) {
        return res.status(400).json({ message: 'Category must belong to this space.' });
      }
    }
    let name = channel.name;
    if (payload.name !== undefined) {
      name = String(payload.name).trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-');
      if (name.length < 3 || name.length > 32) return res.status(400).json({ message: 'Имя канала должно содержать от 3 до 32 символов (латиница, цифры и дефис).' });
    }
    updateChannelSettings.run(name, topic, slowMode, isNsfw, bitrate, userLimit, soundscape, categoryId, channelId);
    recordServerAuditEvent(db, { serverId, actorId: req.user.id, action: 'server.channel.updated', targetType: 'channel', targetId: channelId, details: { fields: Object.keys(payload) } });
    broadcastServerUpdate(serverId);
    const updated = selectChannelById.get(channelId);
    return res.json({ channel: serializeChannel(updated) });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message });
  }
});


app.post('/api/servers/:serverId/channels/:channelId/permissions', ensureAuthenticated, (req, res) => {
  const serverId = Number(req.params.serverId);
  const channelId = Number(req.params.channelId);
  if (!Number.isSafeInteger(serverId) || serverId <= 0 ||
      !Number.isSafeInteger(channelId) || channelId <= 0) {
    return res.status(400).json({ message: 'Invalid server or channel id.' });
  }
  const payload = req.body || {};
  const { targetType, targetId } = payload;
  const allow = payload.allow;
  const deny = payload.deny;
  if (!['role', 'member'].includes(targetType) ||
      !Number.isSafeInteger(targetId) || targetId <= 0) {
    return res.status(400).json({ message: 'Choose a valid role or member target.' });
  }
  const permissionMask = PERMISSIONS.VIEW_CHANNEL | PERMISSIONS.SEND_MESSAGES | PERMISSIONS.MANAGE_MESSAGES |
    PERMISSIONS.CONNECT_VOICE | PERMISSIONS.SPEAK_VOICE | PERMISSIONS.STREAM | PERMISSIONS.PRIORITY_SPEAKER;
  if (!Number.isSafeInteger(allow) || allow < 0 || (allow & ~permissionMask) !== 0 ||
      !Number.isSafeInteger(deny) || deny < 0 || (deny & ~permissionMask) !== 0 ||
      (allow & deny) !== 0 || (allow === 0 && deny === 0)) {
    return res.status(400).json({ message: 'Permission overrides contain invalid or conflicting flags.' });
  }
  const channel = selectChannelById.get(channelId);
  if (!channel || channel.server_id !== serverId) {
    return res.status(404).json({ message: 'Channel not found.' });
  }
  try {
    const actorPermissions = ensurePermission(serverId, req.user.id, PERMISSIONS.MANAGE_CHANNELS);
    const isAdmin = hasPermission(actorPermissions, PERMISSIONS.ADMIN);
    if (!isAdmin && (allow & ~actorPermissions) !== 0) {
      return res.status(403).json({ message: 'You cannot grant channel permissions you do not have.' });
    }
    const target = targetType === 'role'
      ? selectRoleById.get(targetId)
      : selectServerMember.get(serverId, targetId);
    if (!target || (targetType === 'role' && target.server_id !== serverId)) {
      return res.status(404).json({ message: 'Permission target was not found in this space.' });
    }
    if (!isAdmin) {
      const actorRoles = selectMemberRoles.all(serverId, req.user.id);
      const actorPositions = actorRoles.map((role) => Number(role.position)).filter(Number.isFinite);
      if (!actorPositions.length) {
        const defaultRole = selectDefaultRole.get(serverId);
        if (defaultRole && Number.isFinite(Number(defaultRole.position))) actorPositions.push(Number(defaultRole.position));
      }
      const actorCeiling = actorPositions.length ? Math.max(...actorPositions) : -Infinity;
      if (targetType === 'role') {
        if (Number(target.position) >= actorCeiling) {
          return res.status(403).json({ message: 'You cannot edit channel permissions for a role at or above your highest role.' });
        }
      } else {
        const targetServer = selectServerById.get(serverId);
        if (targetId === targetServer?.owner_id) {
          return res.status(403).json({ message: 'You cannot edit channel permissions for the space owner.' });
        }
        const targetRoles = selectMemberRoles.all(serverId, targetId);
        const targetPositions = targetRoles.map((role) => Number(role.position)).filter(Number.isFinite);
        if (!targetPositions.length) {
          const defaultRole = selectDefaultRole.get(serverId);
          if (defaultRole && Number.isFinite(Number(defaultRole.position))) targetPositions.push(Number(defaultRole.position));
        }
        const targetCeiling = targetPositions.length ? Math.max(...targetPositions) : -Infinity;
        if (targetCeiling >= actorCeiling) {
          return res.status(403).json({ message: 'You cannot edit channel permissions for a member at or above your highest role.' });
        }
      }
    }
    upsertOverride.run(channelId, targetType, targetId, allow, deny);
    recordServerAuditEvent(db, { serverId, actorId: req.user.id, action: 'server.channel.permission.updated', targetType, targetId, details: { channelId, allow, deny } });
    broadcastServerUpdate(serverId);
    return res.json({ saved: true, channelId, targetType, targetId, allow, deny });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message });
  }
});

app.delete('/api/servers/:serverId/channels/:channelId/permissions', ensureAuthenticated, (req, res) => {
  const serverId = Number(req.params.serverId);
  const channelId = Number(req.params.channelId);
  const payload = req.body || {};
  const { targetType, targetId } = payload;
  if (!Number.isSafeInteger(serverId) || serverId <= 0 ||
      !Number.isSafeInteger(channelId) || channelId <= 0 ||
      !['role', 'member'].includes(targetType) ||
      !Number.isSafeInteger(targetId) || targetId <= 0) {
    return res.status(400).json({ message: 'Provide valid channel and permission target identifiers.' });
  }
  const channel = selectChannelById.get(channelId);
  if (!channel || channel.server_id !== serverId) {
    return res.status(404).json({ message: 'Channel not found.' });
  }
  try {
    const actorPermissions = ensurePermission(serverId, req.user.id, PERMISSIONS.MANAGE_CHANNELS);
    const target = targetType === 'role'
      ? selectRoleById.get(targetId)
      : selectServerMember.get(serverId, targetId);
    if (!target || (targetType === 'role' && target.server_id !== serverId)) {
      return res.status(404).json({ message: 'Permission target was not found in this space.' });
    }
    if (!hasPermission(actorPermissions, PERMISSIONS.ADMIN)) {
      const actorRoles = selectMemberRoles.all(serverId, req.user.id);
      const actorPositions = actorRoles.map((role) => Number(role.position)).filter(Number.isFinite);
      if (!actorPositions.length) {
        const defaultRole = selectDefaultRole.get(serverId);
        if (defaultRole && Number.isFinite(Number(defaultRole.position))) actorPositions.push(Number(defaultRole.position));
      }
      const actorCeiling = actorPositions.length ? Math.max(...actorPositions) : -Infinity;
      if (targetType === 'role') {
        if (Number(target.position) >= actorCeiling) {
          return res.status(403).json({ message: 'You cannot edit channel permissions for a role at or above your highest role.' });
        }
      } else {
        const targetServer = selectServerById.get(serverId);
        if (targetId === targetServer?.owner_id) {
          return res.status(403).json({ message: 'You cannot edit channel permissions for the space owner.' });
        }
        const targetRoles = selectMemberRoles.all(serverId, targetId);
        const targetPositions = targetRoles.map((role) => Number(role.position)).filter(Number.isFinite);
        if (!targetPositions.length) {
          const defaultRole = selectDefaultRole.get(serverId);
          if (defaultRole && Number.isFinite(Number(defaultRole.position))) targetPositions.push(Number(defaultRole.position));
        }
        const targetCeiling = targetPositions.length ? Math.max(...targetPositions) : -Infinity;
        if (targetCeiling >= actorCeiling) {
          return res.status(403).json({ message: 'You cannot edit channel permissions for a member at or above your highest role.' });
        }
      }
    }
    deleteOverride.run(channelId, targetType, targetId);
    recordServerAuditEvent(db, { serverId, actorId: req.user.id, action: 'server.channel.permission.deleted', targetType, targetId, details: { channelId } });
    broadcastServerUpdate(serverId);
    return res.json({ deleted: true, channelId, targetType, targetId });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message });
  }
});

}

module.exports = { register };
