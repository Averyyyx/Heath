import { useEffect } from 'react';
import { getSocket } from '../../lib/socket';
import type { SignalData } from 'simple-peer';
import { playHearthSound } from '../../lib/sounds';
import type { MessengerSocketEventsOptions } from './useMessengerSocketEvents.types';
import type { IncomingCall } from './useMessengerSocketEvents';
type Options = Pick<MessengerSocketEventsOptions,
  'user' | 'activeConversationId' | 'incomingCall' | 'onIncomingCallHandled' |
  'conversations' | 'pendingIncomingSignalRef' | 'awaitingCallAcceptRef' |
  'queuedCallSignalsRef' | 'pendingGroupSignalsRef' | 'callStateRef' |
  'setIncomingCall' | 'setRingtoneMuted' | 'setCallState' | 'setCallError' |
  'ensureGroupPeers' | 'endCall'
>;
export function useMessengerCallSocketEvents({
  user, activeConversationId, incomingCall, onIncomingCallHandled,
  conversations, pendingIncomingSignalRef, awaitingCallAcceptRef,
  queuedCallSignalsRef, pendingGroupSignalsRef, callStateRef,
  setIncomingCall, setRingtoneMuted, setCallState, setCallError,
  ensureGroupPeers, endCall
}: Options) {
  useEffect(() => {
    if (!user) return;
    const socket = getSocket();
const onSocketDisconnect = () => {
if (callStateRef.current) endCall(false);
if (incomingCall) {
setIncomingCall(null);
pendingIncomingSignalRef.current = null;
onIncomingCallHandled?.();
}
};
const onCallInvite = (payload: IncomingCall) => {
if (payload.conversationId !== activeConversationId) return;
setIncomingCall({ ...payload, mediaType: payload.mediaType === 'video' ? 'video' : 'audio' });
setRingtoneMuted(false);
pendingIncomingSignalRef.current = null;
};
const onCallSignal = ({ conversationId, from, payload }: { conversationId: number; from: number; payload: SignalData }) => {
const current = callStateRef.current;
if (current?.conversationId !== conversationId) return;
if (current.group) {
const targetPeer = current.peers?.[from];
if (targetPeer) targetPeer.signal(payload);
else {
const pending = pendingGroupSignalsRef.current[conversationId] || [];
if (pending.length < 32) pendingGroupSignalsRef.current[conversationId] = [...pending, { from, payload }];
}
} else if (!current.peerUserId || current.peerUserId === from) current.peer?.signal(payload);
};
const onCallAccept = ({ conversationId, mediaType, acceptedParticipants }: {
conversationId: number; mediaType?: 'audio' | 'video'; acceptedParticipants?: number[]
}) => {
const groupCall = callStateRef.current;
if (groupCall?.conversationId === conversationId && groupCall.group && acceptedParticipants) {
ensureGroupPeers(conversationId, acceptedParticipants);
playHearthSound('call-accepted');
return;
}
if (mediaType === 'audio' && callStateRef.current?.conversationId === conversationId) {
const current = callStateRef.current;
const videoTrack = current.localStream?.getVideoTracks()[0];
if (videoTrack) {
current.peer?.removeTrack(videoTrack, current.localStream!);
current.localStream?.removeTrack(videoTrack);
videoTrack.stop();
setCallState({ ...current });
}
}
if (awaitingCallAcceptRef.current !== conversationId) return;
awaitingCallAcceptRef.current = null;
const queued = queuedCallSignalsRef.current.splice(0);
queued.forEach((payload) => socket.emit('call:signal', { conversationId, payload }));
playHearthSound('call-accepted');
};
const onCallReject = ({ conversationId, from }: { conversationId: number; from?: number }) => {
if (awaitingCallAcceptRef.current === conversationId) awaitingCallAcceptRef.current = null;
const current = callStateRef.current;
if (current?.conversationId === conversationId && current.group) {
const declined = conversations.find((item) => item.id === conversationId)?.participants.find((item) => item.id === from);
setCallError((declined?.display_name || declined?.username || 'Участник') + ' отклонил приглашение.');
return;
}
if (current?.conversationId === conversationId) endCall(false);
};
const onCallError = ({ conversationId, message }: { conversationId: number; message: string }) => {
if (callStateRef.current?.conversationId === conversationId) endCall(false);
setCallError(message || 'Не удалось начать звонок.');
playHearthSound('error');
};
const onCallTimeout = ({ conversationId }: { conversationId: number; from?: number }) => {
if (awaitingCallAcceptRef.current === conversationId) awaitingCallAcceptRef.current = null;
const current = callStateRef.current;
// In a group call, another invitee timing out is informational only:
// keep the accepted participants connected and let other invites expire.
if (current?.group && current.conversationId === conversationId) return;
if (current?.conversationId === conversationId) endCall(false);
if (incomingCall?.conversationId === conversationId) {
setIncomingCall(null);
pendingIncomingSignalRef.current = null;
onIncomingCallHandled?.();
}
playHearthSound('call-ended');
};
const onCallEnd = ({ conversationId }: { conversationId: number }) => {
if (callStateRef.current?.conversationId === conversationId) endCall(false);
if (incomingCall?.conversationId === conversationId) { setIncomingCall(null); onIncomingCallHandled?.(); }
};
const onCallParticipantLeft = ({ conversationId, userId }: { conversationId: number; userId: number }) => {
const current = callStateRef.current;
if (!current?.group || current.conversationId !== conversationId) return;
const peer = current.peers?.[userId];
const peers = { ...(current.peers || {}) };
const remoteStreams = { ...(current.remoteStreams || {}) };
delete peers[userId];
delete remoteStreams[userId];
const next = {
...current, peers, remoteStreams,
acceptedUserIds: (current.acceptedUserIds || []).filter((id) => id !== userId),
departedUserIds: [...new Set([...(current.departedUserIds || []), userId])],
remoteStream: Object.values(remoteStreams)[0] || null
};
callStateRef.current = next;
setCallState(next);
peer?.destroy();
};

socket.on('disconnect', onSocketDisconnect);
socket.on('call:ring', onCallInvite);
socket.on('call:signal', onCallSignal);
socket.on('call:accept', onCallAccept);
socket.on('call:decline', onCallReject);
socket.on('call:timeout', onCallTimeout);
socket.on('call:error', onCallError);
socket.on('call:end', onCallEnd);
socket.on('call:participant-left', onCallParticipantLeft);
    return () => {
      socket.off('disconnect', onSocketDisconnect);
      socket.off('call:ring', onCallInvite);
      socket.off('call:signal', onCallSignal);
      socket.off('call:accept', onCallAccept);
      socket.off('call:decline', onCallReject);
      socket.off('call:timeout', onCallTimeout);
      socket.off('call:error', onCallError);
      socket.off('call:end', onCallEnd);
      socket.off('call:participant-left', onCallParticipantLeft);
    };
  }, [user, activeConversationId, incomingCall, onIncomingCallHandled]);
}
