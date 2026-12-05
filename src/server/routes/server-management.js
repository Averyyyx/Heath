'use strict';

function register(context) {
  const {
    PERMISSIONS, Server, app, broadcastServerUpdate,
    db, ensureAuthenticated, ensurePermission, ensureServerMembership, ensureServerOwnership,
    friendActionLimiter, getChannelRoom, getServerSettings, getUserRoom, insertChannel,
    insertRole, insertServer, insertServerMember, io, listChannelsForServer,
    listServerMembersSerialized, listServersForUser, path, removeFileSafe,
    selectChannelById, selectServerById, selectServerMember, serializeChannel,
    serializeServerEntity, server, updateServerProfile, updateServerSettingsRecord, uploadsDir
  } = context;

app.get('/api/servers', ensureAuthenticated, (req, res) => {
  const rows = listServersForUser.all(req.user.id);
  const servers = rows.map((server) => serializeServerEntity(server, req.user.id)).filter(Boolean);
  res.json({ servers });
});

app.post('/api/servers', ensureAuthenticated, (req, res) => {
  const { name, description } = req.body || {};
  const trimmedName = (name || '').trim();
  if (trimmedName.length < 3 || trimmedName.length > 48) {
    return res.status(400).json({ message: 'Server name must be between 3 and 48 characters.' });
  }
  const safeDescription = (description || '').trim().slice(0, 240);
  try {
    const result = insertServer.run(req.user.id, trimmedName, '', safeDescription);
    insertServerMember.run(result.lastInsertRowid, req.user.id, 'owner', '');
    insertRole.run(result.lastInsertRowid, 'Owner', '#f97316', 1000, PERMISSIONS.ADMIN, 0);
    insertRole.run(
      result.lastInsertRowid,
      'Community',
      '#a78bfa',
      0,
      PERMISSIONS.VIEW_CHANNEL | PERMISSIONS.SEND_MESSAGES | PERMISSIONS.CONNECT_VOICE | PERMISSIONS.SPEAK_VOICE | PERMISSIONS.STREAM,
      1
    );
    insertChannel.run(result.lastInsertRowid, 'text', 'general', 'Добро пожаловать в пространство', 0);
    const server = selectServerById.get(result.lastInsertRowid);
    const payload = serializeServerEntity(server, req.user.id);
    broadcastServerUpdate(server.id);
    return res.status(201).json({ server: payload });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to create server.', error: error.message });
  }
});

app.put('/api/servers/:serverId/profile', ensureAuthenticated, (req, res) => {
  const serverId = Number(req.params.serverId);
  if (!Number.isFinite(serverId)) {
    return res.status(400).json({ message: 'Invalid server id.' });
  }
  const payload = req.body || {};
  if (payload.name !== undefined && typeof payload.name !== 'string') {
    return res.status(400).json({ message: 'Server name must be text.' });
  }
  if (payload.description !== undefined && typeof payload.description !== 'string') {
    return res.status(400).json({ message: 'Server description must be text.' });
  }
  if (payload.icon !== undefined && typeof payload.icon !== 'string') {
    return res.status(400).json({ message: 'Server icon must be a URL or empty text.' });
  }
  const name = payload.name === undefined ? undefined : payload.name.trim();
  const description = payload.description === undefined ? undefined : payload.description.trim();
  const icon = payload.icon === undefined ? undefined : payload.icon.trim();
  if (name !== undefined && (name.length < 3 || name.length > 48)) {
    return res.status(400).json({ message: 'Server name must be between 3 and 48 characters.' });
  }
  if (description !== undefined && description.length > 240) {
    return res.status(400).json({ message: 'Server description cannot exceed 240 characters.' });
  }
  if (icon !== undefined && icon.length > 512) {
    return res.status(400).json({ message: 'Server icon URL cannot exceed 512 characters.' });
  }
  try {
    ensurePermission(serverId, req.user.id, PERMISSIONS.MANAGE_SERVER);
    const existing = selectServerById.get(serverId);
    if (!existing) return res.status(404).json({ message: 'Space not found.' });
    updateServerProfile.run(
      name === undefined ? existing.name : name,
      description === undefined ? existing.description : description,
      icon === undefined ? existing.icon : icon,
      serverId
    );
    broadcastServerUpdate(serverId);
    const server = selectServerById.get(serverId);
    return res.json({ server: serializeServerEntity(server, req.user.id) });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message });
  }
});

app.get('/api/servers/:serverId/members', ensureAuthenticated, (req, res) => {
  const serverId = Number(req.params.serverId);
  if (!Number.isFinite(serverId)) {
    return res.status(400).json({ message: 'Invalid server id.' });
  }
  try {
    ensureServerMembership(serverId, req.user.id);
    const members = listServerMembersSerialized(serverId);
    return res.json({ members });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message });
  }
});

app.get('/api/servers/:serverId', ensureAuthenticated, (req, res) => {
  const serverId = Number(req.params.serverId);
  if (!Number.isFinite(serverId)) {
    return res.status(400).json({ message: 'Invalid server id.' });
  }
  try {
    const { server } = ensureServerMembership(serverId, req.user.id);
    return res.json({ server: serializeServerEntity(server, req.user.id) });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message });
  }
});

app.get('/api/servers/:serverId/channels', ensureAuthenticated, (req, res) => {
  const serverId = Number(req.params.serverId);
  if (!Number.isFinite(serverId)) {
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

app.post('/api/servers/:serverId/leave', ensureAuthenticated, friendActionLimiter, (req, res) => {
  const serverId = Number(req.params.serverId);
  if (!Number.isInteger(serverId)) return res.status(400).json({ message: 'Некорректный идентификатор пространства.' });
  const server = selectServerById.get(serverId);
  if (!server || !selectServerMember.get(serverId, req.user.id)) {
    return res.status(404).json({ message: 'Вы не состоите в этом пространстве.' });
  }
  if (server.owner_id === req.user.id) {
    return res.status(400).json({ message: 'Владелец не может покинуть своё пространство. Передайте владение или удалите его в будущем.' });
  }
  try {
    const leaveTransaction = db.transaction(() => {
      db.prepare('DELETE FROM voice_sessions WHERE server_id = ? AND user_id = ?').run(serverId, req.user.id);
      db.prepare('DELETE FROM server_member_roles WHERE server_id = ? AND user_id = ?').run(serverId, req.user.id);
      db.prepare('DELETE FROM server_members WHERE server_id = ? AND user_id = ?').run(serverId, req.user.id);
    });
    leaveTransaction();
    io.to(getUserRoom(req.user.id)).emit('server:leave', { serverId });
    broadcastServerUpdate(serverId);
    return res.json({ left: true, serverId });
  } catch (error) {
    console.error('Leave server failed:', error);
    return res.status(500).json({ message: 'Не удалось покинуть пространство.' });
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
  const trimmedName = name.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-');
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
  if (!Number.isInteger(serverId) || !Number.isInteger(channelId)) {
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
  if (!Number.isFinite(serverId) || !Number.isFinite(channelId)) {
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
    if (channel.type === 'voice' && payload.bitrate !== undefined &&
        (!Number.isSafeInteger(payload.bitrate) || payload.bitrate < 8000 || payload.bitrate > 384000)) {
      return res.status(400).json({ message: 'Voice bitrate must be between 8000 and 384000.' });
    }
    if (channel.type === 'voice' && payload.user_limit !== undefined &&
        (!Number.isSafeInteger(payload.user_limit) || payload.user_limit < 0 || payload.user_limit > 99)) {
      return res.status(400).json({ message: 'Voice user limit must be between 0 and 99.' });
    }
    const allowedSoundscapes = ['', 'Aurora Pulse', 'Neon Drift', 'Forest Bloom', 'Retro Wave'];
    if (payload.soundscape !== undefined &&
        (typeof payload.soundscape !== 'string' || !allowedSoundscapes.includes(payload.soundscape))) {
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

app.get('/api/servers/:serverId/settings', ensureAuthenticated, (req, res) => {
  const serverId = Number(req.params.serverId);
  if (!Number.isFinite(serverId)) {
    return res.status(400).json({ message: 'Invalid server id.' });
  }
  try {
    ensureServerMembership(serverId, req.user.id);
    return res.json({ settings: getServerSettings(serverId) });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message });
  }
});

app.put('/api/servers/:serverId/settings', ensureAuthenticated, (req, res) => {
  const serverId = Number(req.params.serverId);
  if (!Number.isFinite(serverId)) {
    return res.status(400).json({ message: 'Invalid server id.' });
  }
  try {
    ensureServerOwnership(serverId, req.user.id);
    const settings = updateServerSettingsRecord(serverId, req.body || {});
    return res.json({ settings });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message });
  }
});
  require('./server-roles').register(context);
}

module.exports = { register };
