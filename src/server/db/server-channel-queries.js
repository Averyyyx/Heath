'use strict';

function createServerChannelQueries(db) {
  const insertChannelWithSettings = db.prepare(
    'INSERT INTO channels (server_id, type, name, topic, position, category_id, slow_mode_seconds, is_nsfw, bitrate, user_limit, soundscape) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const updateChannelSettings = db.prepare(`
    UPDATE channels
    SET name = ?, topic = ?, slow_mode_seconds = ?, is_nsfw = ?, bitrate = ?, user_limit = ?, soundscape = ?, category_id = ?
    WHERE id = ?
  `);
  const listChannelAttachments = db.prepare('SELECT path FROM server_attachments WHERE channel_id = ?');
  const clearCategoryChildren = db.prepare('UPDATE channels SET category_id = NULL WHERE category_id = ?');
  const deleteChannelReactions = db.prepare("DELETE FROM message_reactions WHERE scope = 'channel' AND message_id IN (SELECT id FROM server_messages WHERE channel_id = ?)");
  const deleteChannelPins = db.prepare("DELETE FROM message_pins WHERE scope = 'channel' AND channel_id = ?");
  const deleteChannelAttachments = db.prepare('DELETE FROM server_attachments WHERE channel_id = ?');
  const deleteChannelMessages = db.prepare('DELETE FROM server_messages WHERE channel_id = ?');
  const deleteChannelReadStates = db.prepare('DELETE FROM channel_read_states WHERE channel_id = ?');
  const deleteChannelVoiceSessions = db.prepare('DELETE FROM voice_sessions WHERE channel_id = ?');
  const deleteChannelOverrides = db.prepare('DELETE FROM channel_permission_overrides WHERE channel_id = ?');
  const deleteChannelRecord = db.prepare('DELETE FROM channels WHERE id = ? AND server_id = ?');
  const reorderChannels = db.transaction((serverId, channelIds) => {
    const updatePosition = db.prepare('UPDATE channels SET position = ? WHERE id = ? AND server_id = ?');
    channelIds.forEach((channelId, position) => updatePosition.run(position, channelId, serverId));
  });
  const deleteChannelData = db.transaction((channelId, serverId) => {
    const attachments = listChannelAttachments.all(channelId);
    clearCategoryChildren.run(channelId);
    deleteChannelReactions.run(channelId);
    deleteChannelPins.run(channelId);
    deleteChannelAttachments.run(channelId);
    deleteChannelMessages.run(channelId);
    deleteChannelReadStates.run(channelId);
    deleteChannelVoiceSessions.run(channelId);
    deleteChannelOverrides.run(channelId);
    deleteChannelRecord.run(channelId, serverId);
    return attachments;
  });

  return {
    insertChannelWithSettings,
    updateChannelSettings,
    reorderChannels,
    deleteChannelData
  };
}

module.exports = { createServerChannelQueries };
