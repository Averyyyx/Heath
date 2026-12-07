'use strict';

function createServerVoiceQueries(db) {
  return {
    selectVoiceSessionByUser: db.prepare('SELECT channel_id, muted, deafened FROM voice_sessions WHERE user_id = ?'),
    selectVoiceSessionByChannelAndUser: db.prepare('SELECT id, muted, deafened FROM voice_sessions WHERE channel_id = ? AND user_id = ?'),
    countVoiceParticipants: db.prepare('SELECT COUNT(*) AS count FROM voice_sessions WHERE channel_id = ?'),
    updateVoiceSessionState: db.prepare('UPDATE voice_sessions SET muted = ?, deafened = ? WHERE channel_id = ? AND user_id = ?'),
    selectVoiceSessionsByChannel: db.prepare(`
      SELECT vs.*, u.username, u.display_name, u.avatar_url, u.avatar_color, u.is_developer, u.badges AS user_badges
      FROM voice_sessions vs
      JOIN users u ON u.id = vs.user_id
      WHERE vs.channel_id = ?
      ORDER BY vs.joined_at ASC
    `),
    upsertVoiceSession: db.prepare(`
      INSERT INTO voice_sessions (server_id, channel_id, user_id, muted, deafened)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(channel_id, user_id) DO UPDATE SET muted = excluded.muted, deafened = excluded.deafened
    `),
    deleteVoiceSession: db.prepare('DELETE FROM voice_sessions WHERE channel_id = ? AND user_id = ?'),
    deleteVoiceSessionsForUser: db.prepare('DELETE FROM voice_sessions WHERE user_id = ?')
  };
}

module.exports = { createServerVoiceQueries };
