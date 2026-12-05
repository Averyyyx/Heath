'use strict';

function register(context) {
  const {
    PERMISSIONS, app, broadcastServerUpdate, db, deleteOverride, ensureAuthenticated, ensurePermission,
    ensureServerMembership, friendActionLimiter, getChannelRoom, hasPermission, io, listChannelsForServer,
    path, removeFileSafe, selectChannelById, selectRoleById, selectServerById, selectServerMember,
    serializeChannel, serializeServerEntity, upsertOverride, uploadsDir
  } = context;

app.get('/api/servers/:serverId/channels', ensureAuthenticated, (req, res) => {
  const serverId = Number(req.params.serverId);
  if (!Number.isSafeInteger(serverId) || serverId <= 0) {
    return res.status(400).json({ message: 'Invalid server id.' });
  }
  try {
    ensureServerMembership(serverId, req.user.id);
    const channels = listChannelsForServer.all(serverId).map(serializeChannel);
    return res.json({ channels });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message });
  }
});

app.post('/api/servers/:serverId/channels', ensureAuthenticated, (req, res) => {
  const serverId = Number(req.params.serverId);
  if (!Number.isFinite(serverId)) {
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
  try {
    ensurePermission(serverId, req.user.id, PERMISSIONS.MANAGE_CHANNELS);
    if (categoryId !== null) {
      const parent = db.prepare('SELECT id, server_id, type FROM channels WHERE id = ?').get(categoryId);
      if (!parent || parent.server_id !== serverId || parent.type !== 'category') {
        return res.status(400).json({ message: 'Category must belong to this space.' });
      }
    }
    const existingCount = listChannelsForServer.all(serverId).length;
    const slowMode = normalizedType === 'text' ? payload.slow_mode_seconds ?? 0 : 0;
    const isNsfw = normalizedType === 'text' && payload.is_nsfw ? 1 : 0;
    const bitrate = normalizedType === 'voice' ? payload.bitrate ?? 64000 : 64000;
    const userLimit = normalizedType === 'voice' ? payload.user_limit ?? 8 : 8;
    const soundscape = normalizedType === 'voice' ? payload.soundscape ?? '' : '';
    db.prepare(
      'INSERT INTO channels (server_id, type, name, topic, position, category_id, slow_mode_seconds, is_nsfw, bitrate, user_limit, soundscape) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(serverId, normalizedType, trimmedName, topic.trim(), existingCount, categoryId, slowMode, isNsfw, bitrate, userLimit, soundscape);
    broadcastServerUpdate(serverId);
    const server = selectServerById.get(serverId);
    return res.status(201).json({ server: serializeServerEntity(server, req.user.id) });
  } catch (error) {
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
  const attachments = db.prepare('SELECT path FROM server_attachments WHERE channel_id = ?').all(channelId);
  try {
    db.transaction(() => {
      db.prepare('UPDATE channels SET category_id = NULL WHERE category_id = ?').run(channelId);
      db.prepare("DELETE FROM message_reactions WHERE scope = 'channel' AND message_id IN (SELECT id FROM server_messages WHERE channel_id = ?)").run(channelId);
      db.prepare("DELETE FROM message_pins WHERE scope = 'channel' AND channel_id = ?").run(channelId);
      db.prepare('DELETE FROM server_attachments WHERE channel_id = ?').run(channelId);
      db.prepare('DELETE FROM server_messages WHERE channel_id = ?').run(channelId);
      db.prepare('DELETE FROM channel_read_states WHERE channel_id = ?').run(channelId);
      db.prepare('DELETE FROM voice_sessions WHERE channel_id = ?').run(channelId);
      db.prepare('DELETE FROM channel_permission_overrides WHERE channel_id = ?').run(channelId);
      db.prepare('DELETE FROM channels WHERE id = ? AND server_id = ?').run(channelId, serverId);
    })();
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
    const channels = db.prepare(
      'SELECT id FROM channels WHERE server_id = ? ORDER BY position ASC, id ASC'
    ).all(serverId);
    const existingIds = channels.map((channel) => channel.id);
    if (existingIds.length !== channelIds.length ||
        existingIds.some((id) => !channelIds.includes(id))) {
      return res.status(400).json({ message: 'The order must include every channel in this space exactly once.' });
    }
    const updatePosition = db.prepare(
      'UPDATE channels SET position = ? WHERE id = ? AND server_id = ?'
    );
    const reorder = db.transaction(() => {
      channelIds.forEach((channelId, position) => updatePosition.run(position, channelId, serverId));
    });
    reorder();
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
      const parent = db.prepare('SELECT id, server_id, type FROM channels WHERE id = ?').get(categoryId);
      if (!parent || parent.server_id !== serverId || parent.type !== 'category' || parent.id === channelId) {
        return res.status(400).json({ message: 'Category must belong to this space.' });
      }
    }
    let name = channel.name;
    if (payload.name !== undefined) {
      name = String(payload.name).trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-');
      if (name.length < 3 || name.length > 32) return res.status(400).json({ message: 'Имя канала должно содержать от 3 до 32 символов (латиница, цифры и дефис).' });
    }
    const update = db.prepare(`
      UPDATE channels
      SET name = ?, topic = ?, slow_mode_seconds = ?, is_nsfw = ?, bitrate = ?, user_limit = ?, soundscape = ?, category_id = ?
      WHERE id = ?
    `);
    update.run(name, topic, slowMode, isNsfw, bitrate, userLimit, soundscape, categoryId, channelId);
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
      (allow & deny) !== 0) {
    return res.status(400).json({ message: 'Permission overrides contain invalid or conflicting flags.' });
  }
  const channel = selectChannelById.get(channelId);
  if (!channel || channel.server_id !== serverId) {
    return res.status(404).json({ message: 'Channel not found.' });
  }
  try {
    const actorPermissions = ensurePermission(serverId, req.user.id, PERMISSIONS.MANAGE_CHANNELS);
    if (!hasPermission(actorPermissions, PERMISSIONS.ADMIN) && (allow & ~actorPermissions) !== 0) {
      return res.status(403).json({ message: 'You cannot grant channel permissions you do not have.' });
    }
    const target = targetType === 'role'
      ? selectRoleById.get(targetId)
      : selectServerMember.get(serverId, targetId);
    if (!target || (targetType === 'role' && target.server_id !== serverId)) {
      return res.status(404).json({ message: 'Permission target was not found in this space.' });
    }
    upsertOverride.run(channelId, targetType, targetId, allow, deny);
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
    ensurePermission(serverId, req.user.id, PERMISSIONS.MANAGE_CHANNELS);
    const target = targetType === 'role'
      ? selectRoleById.get(targetId)
      : selectServerMember.get(serverId, targetId);
    if (!target || (targetType === 'role' && target.server_id !== serverId)) {
      return res.status(404).json({ message: 'Permission target was not found in this space.' });
    }
    deleteOverride.run(channelId, targetType, targetId);
    broadcastServerUpdate(serverId);
    return res.json({ deleted: true, channelId, targetType, targetId });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message });
  }
});

}

module.exports = { register };
