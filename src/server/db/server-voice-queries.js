'use strict';

function createServerVoiceQueries(db) {
  return {
    selectVoiceSessionByUser: db.prepare('SELECT channel_id, muted, deafened FROM voice_sessions WHERE user_id = ?'),
    selectVoiceSessionByChannelAndUser: db.prepare('SELECT id, muted, deafened FROM voice_sessions WHERE channel_id = ? AND user_id = ?'),
    countVoiceParticipants: db.prepare('SELECT COUNT(*) AS count FROM voice_sessions WHERE channel_id = ?'),
    updateVoiceSessionState: db.prepare('UPDATE voice_sessions SET muted = ?, deafened = ? WHERE channel_id = ? AND user_id = ?')
  };
}

module.exports = { createServerVoiceQueries };
