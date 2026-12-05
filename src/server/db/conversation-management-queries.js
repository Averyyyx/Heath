'use strict';

function createConversationManagementQueries(db) {
  return {
    updateConversationTitle: db.prepare('UPDATE conversations SET title = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND type = \'group\''),
    deleteConversationParticipant: db.prepare('DELETE FROM conversation_participants WHERE conversation_id = ? AND user_id = ?'),
    selectConversationMemberCount: db.prepare('SELECT COUNT(*) AS count FROM conversation_participants WHERE conversation_id = ?'),
    selectNextConversationOwner: db.prepare("SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id != ? AND role = 'member' ORDER BY joined_at ASC, id ASC LIMIT 1"),
    updateConversationParticipantRole: db.prepare('UPDATE conversation_participants SET role = ? WHERE conversation_id = ? AND user_id = ?')
  };
}

module.exports = { createConversationManagementQueries };
