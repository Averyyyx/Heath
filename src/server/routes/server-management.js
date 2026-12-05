'use strict';

function register(context) {
  const {
    PERMISSIONS, Server, app, broadcastServerUpdate,
    db, ensureAuthenticated, ensurePermission, ensureServerMembership, ensureServerOwnership,
    friendActionLimiter, getChannelRoom, getServerSettings, getUserRoom, insertChannel, insertRole, insertServer,
    insertServerMember, io, listChannelsForServer, listServerMembersSerialized, listServersForUser,
    selectServerById, selectServerMember, serializeServerEntity,
    server, updateServerProfile, updateServerSettingsRecord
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
    const userRoom = getUserRoom(req.user.id);
    listChannelsForServer.all(serverId).forEach((channel) => {
      io.in?.(userRoom)?.socketsLeave?.(getChannelRoom(channel.id));
    });
    io.to(userRoom).emit('server:leave', { serverId });
    broadcastServerUpdate(serverId);
    return res.json({ left: true, serverId });
  } catch (error) {
    console.error('Leave server failed:', error);
    return res.status(500).json({ message: 'Не удалось покинуть пространство.' });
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
  require('./server-channels').register(context);
}

module.exports = { register };
