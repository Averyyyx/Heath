import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type { Socket } from 'socket.io-client';
import SimplePeer, { type SignalData } from 'simple-peer';
import { getSocket } from '../../lib/socket';
import { playHearthSound } from '../../lib/sounds';
import type {
  ChannelMessage,
  Conversation,
  Message,
  MessageDelivery,
  MessagePin,
  MessageReaction,
  Server,
  User
} from '../../types';

export type MessageStore = Record<number, Message[]>;
export type ChannelMessageStore = Record<number, ChannelMessage[]>;
export type CallState = {
  conversationId: number;
  peer: SimplePeer.Instance | null;
  peerUserId?: number;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  peers?: Record<number, SimplePeer.Instance>;
  remoteStreams?: Record<number, MediaStream>;
  acceptedUserIds?: number[];
  departedUserIds?: number[];
  group?: boolean;
  isScreenSharing: boolean;
  initiator: boolean;
  mediaType?: 'audio' | 'video';
  startedAt: number;
};
export type IncomingCall = {
  conversationId: number;
  from: number;
  user: User;
  mediaType: 'audio' | 'video';
  groupTitle?: string;
};
type WorkspaceMode = 'servers' | 'friends';
type Setter<T> = Dispatch<SetStateAction<T>>;

export function appendUniqueMessage(store: MessageStore, conversationId: number, message: Message): MessageStore {
  const current = store[conversationId] || [];
  if (current.some((item) => item.id === message.id)) return store;
  return { ...store, [conversationId]: [...current, message] };
}

export function appendUniqueChannelMessage(store: ChannelMessageStore, channelId: number, message: ChannelMessage): ChannelMessageStore {
  const current = store[channelId] || [];
  if (current.some((item) => item.id === message.id)) return store;
  return { ...store, [channelId]: [...current, message] };
}

type MessengerSocketEventsOptions = {
  user: User;
  activeConversationId: number | null;
  incomingCall: IncomingCall | null;
  onIncomingCallHandled?: () => void;
  conversations: Conversation[];
  socketRef: MutableRefObject<Socket | null>;
  activeServerIdRef: MutableRefObject<number | null>;
  pendingIncomingSignalRef: MutableRefObject<SignalData | null>;
  awaitingCallAcceptRef: MutableRefObject<number | null>;
  queuedCallSignalsRef: MutableRefObject<SignalData[]>;
  pendingGroupSignalsRef: MutableRefObject<Record<number, Array<{ from: number; payload: SignalData }>>>;
  callStateRef: MutableRefObject<CallState | null>;
  setConversations: Setter<Conversation[]>;
  setMessageStore: Setter<MessageStore>;
  setAnimatedMessageIds: Setter<string[]>;
  setTypingUser: Setter<User | null>;
  setIncomingCall: Setter<IncomingCall | null>;
  setRingtoneMuted: Setter<boolean>;
  setCallState: Setter<CallState | null>;
  setCallError: Setter<string>;
  setServers: Setter<Server[]>;
  setActiveServerId: Setter<number | null>;
  setActiveChannelId: Setter<number | null>;
  setShowMembersPanel: Setter<boolean>;
  setMode: Setter<WorkspaceMode>;
  setChannelMessages: Setter<ChannelMessageStore>;
  setPinnedMessages: Setter<Array<Message | ChannelMessage>>;
  ensureGroupPeers: (conversationId: number, acceptedParticipants: number[]) => void;
  endCall: (notify?: boolean) => void;
  activeChannelId: number | null;
};

export function useMessengerSocketEvents({
  user,
  activeConversationId,
  incomingCall,
  onIncomingCallHandled,
  conversations,
  socketRef,
  activeServerIdRef,
  pendingIncomingSignalRef,
  awaitingCallAcceptRef,
  queuedCallSignalsRef,
  pendingGroupSignalsRef,
  callStateRef,
  setConversations,
  setMessageStore,
  setAnimatedMessageIds,
  setTypingUser,
  setIncomingCall,
  setRingtoneMuted,
  setCallState,
  setCallError,
  setServers,
  setActiveServerId,
  setActiveChannelId,
  setShowMembersPanel,
  setMode,
  setChannelMessages,
  setPinnedMessages,
  ensureGroupPeers,
  endCall,
  activeChannelId
}: MessengerSocketEventsOptions) {
  useEffect(() => {
        if (!user) return;
        const socket = getSocket();
        socketRef.current = socket;
        const onConversationUpsert = ({ conversation }: { conversation: Conversation }) => {
          setConversations((prev) => prev.some((item) => item.id === conversation.id)
            ? prev.map((item) => item.id === conversation.id ? conversation : item)
            : [conversation, ...prev]);
        };
        const onMessageNew = ({ conversationId, message }: { conversationId: number; message: Message }) => {
          setMessageStore((prev) => appendUniqueMessage(prev, conversationId, message));
          if (message.author.id !== user.id) {
            const key = `dm:${message.id}`;
            setAnimatedMessageIds((current) => [...current.filter((item) => item !== key), key]);
            window.setTimeout(() => setAnimatedMessageIds((current) => current.filter((item) => item !== key)), 850);
          }
        };
        const onMessageAck = ({ conversationId, message }: { conversationId: number; message: Message }) =>
          setMessageStore((prev) => appendUniqueMessage(prev, conversationId, message));
        const onMessageDeliveryUpdate = ({ conversationId, messageId, delivery }: { conversationId: number; messageId: number; delivery: MessageDelivery }) =>
          setMessageStore((prev) => ({ ...prev, [conversationId]: (prev[conversationId] || []).map((item) => item.id === messageId ? { ...item, delivery } : item) }));
        const onMessageUpdate = ({ conversationId, message }: { conversationId: number; message: Message }) =>
          setMessageStore((prev) => ({ ...prev, [conversationId]: (prev[conversationId] || []).map((item) => item.id === message.id ? message : item) }));
        const onMessagePinUpdate = ({ conversationId, messageId, pin }: { conversationId: number; messageId: number; pin: MessagePin | null }) => {
          setMessageStore((prev) => ({ ...prev, [conversationId]: (prev[conversationId] || []).map((item) => item.id === messageId ? { ...item, pin } : item) }));
          setPinnedMessages((prev) => pin ? prev : prev.filter((item) => item.id !== messageId));
        };
        const onMessageReactionsUpdate = ({ conversationId, messageId, reactions }: { conversationId: number; messageId: number; reactions: MessageReaction[] }) =>
          setMessageStore((prev) => ({ ...prev, [conversationId]: (prev[conversationId] || []).map((item) => item.id === messageId ? { ...item, reactions } : item) }));
        const onMessageDelete = ({ conversationId, messageId }: { conversationId: number; messageId: number }) =>
          setMessageStore((prev) => ({ ...prev, [conversationId]: (prev[conversationId] || []).filter((message) => message.id !== messageId) }));
        const onTyping = ({ conversationId, user: typing, isTyping }: { conversationId: number; user: User; isTyping: boolean }) => {
          if (conversationId !== activeConversationId || typing?.id === user.id) return;
          setTypingUser(isTyping ? typing : null);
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
        const onServerUpsert = ({ server }: { server: Server }) => {
          setServers((prev) => prev.some((item) => item.id === server.id)
            ? prev.map((item) => item.id === server.id ? server : item)
            : [...prev, server]);
        };
        const onServerKick = ({ serverId }: { serverId: number }) => {
          setServers((prev) => prev.filter((server) => server.id !== serverId));
          if (activeServerIdRef.current === serverId) {
            setActiveServerId(null);
            setActiveChannelId(null);
            setShowMembersPanel(false);
            setMode('friends');
          }
        };
        const onServerMessageUpdate = ({ channelId, message }: { channelId: number; message: ChannelMessage }) => {
          setChannelMessages((prev) => ({
            ...prev,
            [channelId]: (prev[channelId] || []).map((item) => item.id === message.id ? message : item)
          }));
        };
        const onChannelPinUpdate = ({ channelId, messageId, pin }: { channelId: number; messageId: number; pin: MessagePin | null }) => {
          setChannelMessages((prev) => ({ ...prev, [channelId]: (prev[channelId] || []).map((item) => item.id === messageId ? { ...item, pin } : item) }));
          setPinnedMessages((prev) => pin ? prev : prev.filter((item) => item.id !== messageId));
        };
        const onChannelReactionsUpdate = ({ channelId, messageId, reactions }: { channelId: number; messageId: number; reactions: MessageReaction[] }) =>
          setChannelMessages((prev) => ({ ...prev, [channelId]: (prev[channelId] || []).map((item) => item.id === messageId ? { ...item, reactions } : item) }));
        const onChannelReadUpdate = ({ channelId, userId, previousReadMessageId, lastReadMessageId }: {
          channelId: number; userId: number; previousReadMessageId: number; lastReadMessageId: number
        }) => {
          setChannelMessages((prev) => ({
            ...prev,
            [channelId]: (prev[channelId] || []).map((message) => {
              if (message.author.id === userId || message.id <= previousReadMessageId || message.id > lastReadMessageId) return message;
              const receipt = message.read_receipt || { read_count: 0, member_count: 0 };
              return { ...message, read_receipt: {
                ...receipt,
                read_count: Math.min(receipt.member_count, receipt.read_count + 1)
              } };
            })
          }));
        };
        const onChannelMessage = ({ channelId, message }: { channelId: number; message: ChannelMessage }) => {
          setChannelMessages((prev) => appendUniqueChannelMessage(prev, channelId, message));
          if (message.author.id !== user.id) {
            const key = `channel:${message.id}`;
            setAnimatedMessageIds((current) => [...current.filter((item) => item !== key), key]);
            window.setTimeout(() => setAnimatedMessageIds((current) => current.filter((item) => item !== key)), 850);
          }
        };
        const onChannelMessageDelete = ({ channelId, messageId }: { channelId: number; messageId: number }) =>
          setChannelMessages((prev) => ({ ...prev, [channelId]: (prev[channelId] || []).filter((message) => message.id !== messageId) }));
        const onChannelDeleted = ({ serverId, channelId }: { serverId: number; channelId: number }) => {
          setServers((prev) => prev.map((server) => server.id === serverId ? { ...server, channels: server.channels.filter((channel) => channel.id !== channelId) } : server));
          if (activeChannelId === channelId) setActiveChannelId(null);
        };
        const onSocketError = (payload: { message?: string }) => console.warn('Socket error', payload);
    
        socket.on('conversation:upsert', onConversationUpsert);
        socket.on('message:new', onMessageNew);
        socket.on('message:ack', onMessageAck);
        socket.on('message:delivery:update', onMessageDeliveryUpdate);
        socket.on('message:update', onMessageUpdate);
        socket.on('message:reactions:update', onMessageReactionsUpdate);
        socket.on('message:pin:update', onMessagePinUpdate);
        socket.on('message:delete', onMessageDelete);
        socket.on('typing', onTyping);
        socket.on('call:ring', onCallInvite);
        socket.on('call:signal', onCallSignal);
        socket.on('call:accept', onCallAccept);
        socket.on('call:decline', onCallReject);
        socket.on('call:timeout', onCallTimeout);
        socket.on('call:error', onCallError);
        socket.on('call:end', onCallEnd);
        socket.on('call:participant-left', onCallParticipantLeft);
        socket.on('server:upsert', onServerUpsert);
        socket.on('server:kick', onServerKick);
        socket.on('channel:message:new', onChannelMessage);
        socket.on('channel:reactions:update', onChannelReactionsUpdate);
        socket.on('channel:pin:update', onChannelPinUpdate);
        socket.on('channel:read:update', onChannelReadUpdate);
        socket.on('server:message:update', onServerMessageUpdate);
        socket.on('channel:message:delete', onChannelMessageDelete);
        socket.on('channel:deleted', onChannelDeleted);
        socket.on('error', onSocketError);
        return () => {
          socket.off('conversation:upsert', onConversationUpsert);
          socket.off('message:new', onMessageNew);
          socket.off('message:ack', onMessageAck);
          socket.off('message:delivery:update', onMessageDeliveryUpdate);
          socket.off('message:update', onMessageUpdate);
          socket.off('message:reactions:update', onMessageReactionsUpdate);
          socket.off('message:pin:update', onMessagePinUpdate);
          socket.off('message:delete', onMessageDelete);
          socket.off('typing', onTyping);
          socket.off('call:ring', onCallInvite);
          socket.off('call:signal', onCallSignal);
          socket.off('call:accept', onCallAccept);
          socket.off('call:decline', onCallReject);
          socket.off('call:timeout', onCallTimeout);
          socket.off('call:error', onCallError);
          socket.off('call:end', onCallEnd);
          socket.off('call:participant-left', onCallParticipantLeft);
          socket.off('server:upsert', onServerUpsert);
          socket.off('server:kick', onServerKick);
          socket.off('channel:message:new', onChannelMessage);
          socket.off('channel:reactions:update', onChannelReactionsUpdate);
          socket.off('channel:pin:update', onChannelPinUpdate);
          socket.off('channel:read:update', onChannelReadUpdate);
          socket.off('server:message:update', onServerMessageUpdate);
          socket.off('channel:message:delete', onChannelMessageDelete);
          socket.off('channel:deleted', onChannelDeleted);
          socket.off('error', onSocketError);
          socketRef.current = null;
        };
  }, [user, activeConversationId, incomingCall, onIncomingCallHandled]);
}
