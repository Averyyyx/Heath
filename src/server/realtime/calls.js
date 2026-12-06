'use strict';

function registerCallHandlers(socket, context) {
  const {
    activeCallParticipants, ensureConversationAccess, getConversationParticipants,
    sanitizeUser, io, getUserRoom
  } = context;

  const getSafeConversationId = (value) => {
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Некорректный диалог.');
    return id;
  };

  const emitToInvited = (call, event, payload, excludedUserId) => {
    call.invited.forEach((participantId) => {
      if (participantId !== excludedUserId) io.to(getUserRoom(participantId)).emit(event, payload);
    });
  };

  const handleCallRing = ({ conversationId, mediaType = 'audio' }) => {
    try {
      const safeConversationId = getSafeConversationId(conversationId);
      ensureConversationAccess(safeConversationId, socket.user.id);
      const participants = getConversationParticipants(safeConversationId);
      if (participants.length > 6) {
        socket.emit('call:error', {
          conversationId: safeConversationId,
          message: 'В mesh-звонке одновременно могут участвовать не более шести человек.'
        });
        return;
      }
      if (participants.length < 2 || !participants.some((participant) => participant.id === socket.user.id)) {
        throw new Error('Для звонка нужны участники этого диалога.');
      }
      if (activeCallParticipants.has(safeConversationId)) {
        throw new Error('В этом диалоге уже идёт звонок.');
      }

      const invited = new Set(participants.map((participant) => participant.id));
      activeCallParticipants.set(safeConversationId, {
        callerId: socket.user.id,
        accepted: new Set([socket.user.id]),
        invited,
        declined: new Set()
      });
      const invitation = {
        conversationId: safeConversationId,
        from: socket.user.id,
        user: sanitizeUser(socket.user),
        mediaType: mediaType === 'video' ? 'video' : 'audio',
        participants
      };
      participants.filter((participant) => participant.id !== socket.user.id).forEach((participant) => {
        io.to(getUserRoom(participant.id)).emit('call:ring', invitation);
        io.to(getUserRoom(participant.id)).emit('call:invite', invitation);
      });
    } catch (error) {
      socket.emit('error', { message: error.message });
    }
  };

  socket.on('call:ring', handleCallRing);
  socket.on('call:invite', handleCallRing);

  socket.on('call:accept', ({ conversationId, mediaType = 'audio' }) => {
    try {
      const safeConversationId = getSafeConversationId(conversationId);
      ensureConversationAccess(safeConversationId, socket.user.id);
      const call = activeCallParticipants.get(safeConversationId);
      if (!call) throw new Error('Этот звонок уже завершён.');
      if (!call.invited.has(socket.user.id) || call.declined.has(socket.user.id)) {
        throw new Error('Приглашение больше недоступно.');
      }
      if (call.accepted.has(socket.user.id)) return;

      call.accepted.add(socket.user.id);
      const accepted = {
        conversationId: safeConversationId,
        from: socket.user.id,
        mediaType: mediaType === 'video' ? 'video' : 'audio',
        acceptedParticipants: [...call.accepted]
      };
      call.accepted.forEach((participantId) => {
        io.to(getUserRoom(participantId)).emit('call:accept', accepted);
      });
    } catch (error) {
      socket.emit('error', { message: error.message });
    }
  });

  const handleCallDecline = ({ conversationId }) => {
    try {
      const safeConversationId = getSafeConversationId(conversationId);
      ensureConversationAccess(safeConversationId, socket.user.id);
      const call = activeCallParticipants.get(safeConversationId);
      if (!call) return;
      if (!call.invited.has(socket.user.id) || call.accepted.has(socket.user.id)) {
        throw new Error('Нет активного приглашения, которое можно отклонить.');
      }
      if (call.declined.has(socket.user.id)) return;

      call.declined.add(socket.user.id);
      const payload = { conversationId: safeConversationId, from: socket.user.id };
      emitToInvited(call, 'call:decline', payload, socket.user.id);
      emitToInvited(call, 'call:reject', payload, socket.user.id);
      if (call.accepted.size === 1 && call.declined.size >= call.invited.size - 1) {
        activeCallParticipants.delete(safeConversationId);
        emitToInvited(call, 'call:end', payload, socket.user.id);
      }
    } catch (error) {
      socket.emit('error', { message: error.message });
    }
  };
  socket.on('call:decline', handleCallDecline);
  socket.on('call:reject', handleCallDecline);

  socket.on('call:timeout', ({ conversationId }) => {
    try {
      const safeConversationId = getSafeConversationId(conversationId);
      ensureConversationAccess(safeConversationId, socket.user.id);
      const call = activeCallParticipants.get(safeConversationId);
      if (!call) return;

      // The caller timing out ends the call. A single invitee timing out must
      // not destroy an established group mesh or other pending invitations.
      if (call.callerId === socket.user.id) {
        activeCallParticipants.delete(safeConversationId);
        emitToInvited(call, 'call:end', {
          conversationId: safeConversationId, from: socket.user.id
        }, socket.user.id);
        return;
      }

      if (!call.invited.has(socket.user.id) || call.accepted.has(socket.user.id)) return;
      if (call.declined.has(socket.user.id)) return;
      call.declined.add(socket.user.id);

      if (call.accepted.size === 1 && call.declined.size >= call.invited.size - 1) {
        activeCallParticipants.delete(safeConversationId);
        emitToInvited(call, 'call:end', {
          conversationId: safeConversationId, from: socket.user.id
        }, socket.user.id);
        return;
      }

      call.accepted.forEach((participantId) => {
        io.to(getUserRoom(participantId)).emit('call:timeout', {
          conversationId: safeConversationId, from: socket.user.id
        });
      });
    } catch (error) {
      socket.emit('error', { message: error.message });
    }
  });

  socket.on('call:signal', ({ conversationId, to, payload }) => {
    try {
      const safeConversationId = getSafeConversationId(conversationId);
      ensureConversationAccess(safeConversationId, socket.user.id);
      const call = activeCallParticipants.get(safeConversationId);
      if (!call || !call.accepted.has(socket.user.id)) {
        throw new Error('Сначала примите приглашение в звонок.');
      }
      if (!payload || Buffer.byteLength(JSON.stringify(payload), 'utf8') > 256 * 1024) {
        throw new Error('Некорректный или слишком большой сигнал WebRTC.');
      }

      const hasTarget = to !== undefined && to !== null && to !== '';
      if (hasTarget) {
        const targetId = Number(to);
        if (!Number.isSafeInteger(targetId) || targetId <= 0 ||
            !call.accepted.has(targetId)) {
          throw new Error('Оба участника должны принять звонок до обмена WebRTC-сигналами.');
        }
        if (!getConversationParticipants(safeConversationId).some((participant) => participant.id === targetId)) {
          throw new Error('Получатель не состоит в этом диалоге.');
        }
        ensureConversationAccess(safeConversationId, targetId);
        io.to(getUserRoom(targetId)).emit('call:signal', {
          conversationId: safeConversationId, from: socket.user.id, payload
        });
        return;
      }

      // The delayed initial offer in a one-to-one call is broadcast only after
      // the invitee accepts. Group mesh signals must always name one peer.
      if (call.callerId !== socket.user.id || call.invited.size !== 2) {
        throw new Error('Для этого звонка необходимо указать получателя сигнала.');
      }
      const recipients = [...call.accepted].filter((participantId) => participantId !== socket.user.id);
      if (recipients.length !== 1) throw new Error('Нет принявшего приглашение получателя сигнала.');
      recipients.forEach((recipientId) => {
        ensureConversationAccess(safeConversationId, recipientId);
        io.to(getUserRoom(recipientId)).emit('call:signal', {
          conversationId: safeConversationId, from: socket.user.id, payload
        });
      });
    } catch (error) {
      socket.emit('error', { message: error.message });
    }
  });

  socket.on('call:end', ({ conversationId }) => {
    try {
      const safeConversationId = getSafeConversationId(conversationId);
      ensureConversationAccess(safeConversationId, socket.user.id);
      const call = activeCallParticipants.get(safeConversationId);
      if (!call) return;
      if (!call.invited.has(socket.user.id)) throw new Error('Вы не приглашены в этот звонок.');

      if (call.callerId === socket.user.id) {
        activeCallParticipants.delete(safeConversationId);
        emitToInvited(call, 'call:end', {
          conversationId: safeConversationId, from: socket.user.id
        }, socket.user.id);
        return;
      }
      if (!call.accepted.has(socket.user.id)) {
        throw new Error('Принять звонок нужно до завершения участия в нём.');
      }

      if (call.invited.size > 2) {
        call.accepted.delete(socket.user.id);
        call.accepted.forEach((participantId) => {
          io.to(getUserRoom(participantId)).emit('call:participant-left', {
            conversationId: safeConversationId, userId: socket.user.id
          });
        });
        return;
      }

      activeCallParticipants.delete(safeConversationId);
      emitToInvited(call, 'call:end', {
        conversationId: safeConversationId, from: socket.user.id
      }, socket.user.id);
    } catch (error) {
      socket.emit('error', { message: error.message });
    }
  });
}

module.exports = { registerCallHandlers };
