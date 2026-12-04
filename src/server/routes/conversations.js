'use strict';

function registerConversationRoutes({ app, ensureAuthenticated, friendActionLimiter, db, listConversationsForUser, serializeConversation, normalizeHandle, selectUserByUsername, selectUserById, ensureFriends, selectConversationBetween, insertConversation, insertParticipant, selectConversationById, broadcastConversationUpdate }) {
  app.get('/api/conversations', ensureAuthenticated, (req, res) => {
    const rows = listConversationsForUser.all(req.user.id);
    const conversations = rows
      .map((conversation) => serializeConversation(conversation, req.user.id))
      .filter(Boolean);
    res.json({ conversations });
  });
  
  app.post('/api/conversations/dm', ensureAuthenticated, (req, res) => {
    const { username } = req.body;
    const normalizedHandle = normalizeHandle(username);
    if (!normalizedHandle) {
      return res.status(400).json({ message: 'Username is required.' });
    }
    const target = selectUserByUsername.get(normalizedHandle);
    if (!target) {
      return res.status(404).json({ message: 'User not found.' });
    }
    if (target.id === req.user.id) {
      return res.status(400).json({ message: 'Cannot create DM with yourself.' });
    }
    if (!ensureFriends(req.user.id, target.id)) {
      return res.status(403).json({ message: 'Only friends can start DMs.' });
    }
  
    let conversation = selectConversationBetween.get(req.user.id, target.id);
    if (!conversation) {
      const result = insertConversation.run('dm', null);
      insertParticipant.run(result.lastInsertRowid, req.user.id, 'owner');
      insertParticipant.run(result.lastInsertRowid, target.id, 'member');
      conversation = selectConversationById.get(result.lastInsertRowid);
      broadcastConversationUpdate(conversation.id);
    }
  
    const payload = serializeConversation(conversation, req.user.id);
    res.status(201).json({ conversation: payload });
  });

  app.post('/api/conversations/group', ensureAuthenticated, friendActionLimiter, (req, res) => {
    const rawIds = req.body?.userIds;
    if (!Array.isArray(rawIds) || rawIds.length < 2 || rawIds.length > 9) {
      return res.status(400).json({ message: 'Choose between 2 and 9 friends for a group.' });
    }
    const userIds = rawIds.map(Number);
    if (userIds.some((id) => !Number.isSafeInteger(id) || id <= 0)
      || new Set(userIds).size !== userIds.length
      || userIds.includes(req.user.id)) {
      return res.status(400).json({ message: 'The selected participants are invalid.' });
    }
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 64) : '';
    const participants = [];
    for (const userId of userIds) {
      const participant = selectUserById.get(userId);
      if (!participant) return res.status(404).json({ message: 'A selected user was not found.' });
      if (!ensureFriends(req.user.id, userId)) {
        return res.status(403).json({ message: 'Group conversations can only include your friends.' });
      }
      participants.push(participant);
    }
    let conversation;
    try {
      const createGroup = db.transaction(() => {
        const result = insertConversation.run('group', title || null);
        const conversationId = Number(result.lastInsertRowid);
        insertParticipant.run(conversationId, req.user.id, 'owner');
        for (const participant of participants) insertParticipant.run(conversationId, participant.id, 'member');
        return selectConversationById.get(conversationId);
      });
      conversation = createGroup();
    } catch {
      return res.status(500).json({ message: 'Could not create the group conversation.' });
    }
    broadcastConversationUpdate(conversation.id);
    return res.status(201).json({ conversation: serializeConversation(conversation, req.user.id) });
  });
}

module.exports = { registerConversationRoutes };
