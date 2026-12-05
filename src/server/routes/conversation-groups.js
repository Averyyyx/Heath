'use strict';

function getGroupAccess(conversationId, userId, selectConversationById, selectParticipant) {
  const conversation = selectConversationById.get(conversationId);
  if (!conversation) return { error: { status: 404, message: 'Group conversation not found.' } };
  if (conversation.type !== 'group') return { error: { status: 400, message: 'This action is only available in group conversations.' } };
  const participant = selectParticipant.get(conversationId, userId);
  if (!participant) return { error: { status: 403, message: 'You are not a participant in this conversation.' } };
  return { conversation, participant };
}

function registerGroupRenameRoute(context) {
  const { app, ensureAuthenticated, friendActionLimiter, selectConversationById, selectParticipant, updateConversationTitle, serializeConversation, broadcastConversationUpdate } = context;
  app.patch('/api/conversations/:conversationId', ensureAuthenticated, friendActionLimiter, (req, res) => {
    const conversationId = Number(req.params.conversationId);
    if (!Number.isSafeInteger(conversationId) || conversationId <= 0) return res.status(400).json({ message: 'Invalid conversation identifier.' });
    const access = getGroupAccess(conversationId, req.user.id, selectConversationById, selectParticipant);
    if (access.error) return res.status(access.error.status).json({ message: access.error.message });
    if (access.participant.role !== 'owner') return res.status(403).json({ message: 'Only the group owner can rename this conversation.' });
    if (typeof req.body?.title !== 'string' || req.body.title.length > 64) return res.status(400).json({ message: 'Group title must be text of at most 64 characters.' });
    updateConversationTitle.run(req.body.title.trim() || null, conversationId);
    broadcastConversationUpdate(conversationId);
    return res.json({ conversation: serializeConversation(selectConversationById.get(conversationId), req.user.id) });
  });
}

function registerGroupInviteRoute(context) {
  const {
    app, ensureAuthenticated, friendActionLimiter, selectConversationById, selectParticipant,
    selectUserById, ensureFriends, selectConversationMemberCount, db, insertParticipant,
    updateConversationTimestamp, serializeConversation, broadcastConversationUpdate
  } = context;
  app.post('/api/conversations/:conversationId/participants', ensureAuthenticated, friendActionLimiter, (req, res) => {
    const conversationId = Number(req.params.conversationId);
    if (!Number.isSafeInteger(conversationId) || conversationId <= 0) return res.status(400).json({ message: 'Invalid conversation identifier.' });
    const access = getGroupAccess(conversationId, req.user.id, selectConversationById, selectParticipant);
    if (access.error) return res.status(access.error.status).json({ message: access.error.message });
    if (access.participant.role !== 'owner') return res.status(403).json({ message: 'Only the group owner can add participants.' });
    const userIds = req.body?.userIds;
    if (!Array.isArray(userIds) || userIds.length < 1 || userIds.length > 9 ||
        userIds.some((id) => !Number.isSafeInteger(id) || id <= 0) ||
        new Set(userIds).size !== userIds.length || userIds.includes(req.user.id)) {
      return res.status(400).json({ message: 'Choose between 1 and 9 valid friends.' });
    }
    const memberCount = selectConversationMemberCount.get(conversationId)?.count || 0;
    if (memberCount + userIds.length > 10) return res.status(400).json({ message: 'Group conversations can have at most 10 participants.' });
    for (const userId of userIds) {
      if (!selectUserById.get(userId)) return res.status(404).json({ message: 'A selected user was not found.' });
      if (!ensureFriends(req.user.id, userId)) return res.status(403).json({ message: 'You can only add friends to a group.' });
      if (selectParticipant.get(conversationId, userId)) return res.status(409).json({ message: 'A selected user is already in this group.' });
    }
    try {
      db.transaction(() => userIds.forEach((userId) => insertParticipant.run(conversationId, userId, 'member')))();
    } catch {
      return res.status(500).json({ message: 'Could not add group participants.' });
    }
    updateConversationTimestamp.run(conversationId);
    broadcastConversationUpdate(conversationId);
    return res.status(201).json({ conversation: serializeConversation(selectConversationById.get(conversationId), req.user.id) });
  });
}

function registerGroupRemoveParticipantRoute(context) {
  const {
    app, ensureAuthenticated, friendActionLimiter, selectConversationById, selectParticipant,
    selectNextConversationOwner, db, updateConversationParticipantRole, deleteConversationParticipant,
    updateConversationTimestamp, serializeConversation, broadcastConversationUpdate
  } = context;
  app.delete('/api/conversations/:conversationId/participants/:userId', ensureAuthenticated, friendActionLimiter, (req, res) => {
    const conversationId = Number(req.params.conversationId);
    const targetUserId = Number(req.params.userId);
    if (!Number.isSafeInteger(conversationId) || conversationId <= 0 || !Number.isSafeInteger(targetUserId) || targetUserId <= 0) {
      return res.status(400).json({ message: 'Invalid conversation or participant identifier.' });
    }
    const access = getGroupAccess(conversationId, req.user.id, selectConversationById, selectParticipant);
    if (access.error) return res.status(access.error.status).json({ message: access.error.message });
    const target = selectParticipant.get(conversationId, targetUserId);
    if (!target) return res.status(404).json({ message: 'Participant not found.' });
    const isLeaving = targetUserId === req.user.id;
    if (access.participant.role !== 'owner' && !isLeaving) return res.status(403).json({ message: 'Only the group owner can remove other participants.' });
    if (target.role === 'owner' && !isLeaving) return res.status(403).json({ message: 'The group owner cannot be removed by another participant.' });
    if (isLeaving && access.participant.role === 'owner') {
      const nextOwner = selectNextConversationOwner.get(conversationId, req.user.id);
      if (!nextOwner) return res.status(400).json({ message: 'Add another participant before leaving this group.' });
      db.transaction(() => {
        updateConversationParticipantRole.run('owner', conversationId, nextOwner.user_id);
        deleteConversationParticipant.run(conversationId, req.user.id);
      })();
    } else {
      deleteConversationParticipant.run(conversationId, targetUserId);
    }
    updateConversationTimestamp.run(conversationId);
    broadcastConversationUpdate(conversationId);
    if (isLeaving) return res.json({ left: true });
    return res.json({ conversation: serializeConversation(selectConversationById.get(conversationId), req.user.id) });
  });
}

function registerConversationGroupRoutes(context) {
  registerGroupRenameRoute(context);
  registerGroupInviteRoute(context);
  registerGroupRemoveParticipantRoute(context);
}

module.exports = { registerConversationGroupRoutes };
