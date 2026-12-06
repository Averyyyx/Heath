import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { Socket } from 'socket.io-client';
import type { SignalData } from 'simple-peer';
import type SimplePeer from 'simple-peer';
import type { ChannelMessage, Conversation, Message, Server, User } from '../../types';
import type { MessageStore, ChannelMessageStore } from './message-store';
export type CallState = {
  conversationId: number; peer: SimplePeer.Instance | null; peerUserId?: number;
  localStream: MediaStream | null; remoteStream: MediaStream | null;
  peers?: Record<number, SimplePeer.Instance>; remoteStreams?: Record<number, MediaStream>;
  acceptedUserIds?: number[]; departedUserIds?: number[]; group?: boolean;
  isScreenSharing: boolean; initiator: boolean; mediaType?: 'audio' | 'video'; startedAt: number;
};
export type IncomingCall = {
  conversationId: number; from: number; user: User; mediaType: 'audio' | 'video'; groupTitle?: string;
};
type WorkspaceMode = 'servers' | 'friends';
type Setter<T> = Dispatch<SetStateAction<T>>;
export type MessengerSocketEventsOptions = {
  user: User; activeConversationId: number | null; incomingCall: IncomingCall | null;
  onIncomingCallHandled?: () => void; conversations: Conversation[];
  socketRef: MutableRefObject<Socket | null>; activeServerIdRef: MutableRefObject<number | null>;
  pendingIncomingSignalRef: MutableRefObject<SignalData | null>;
  awaitingCallAcceptRef: MutableRefObject<number | null>; queuedCallSignalsRef: MutableRefObject<SignalData[]>;
  pendingGroupSignalsRef: MutableRefObject<Record<number, Array<{ from: number; payload: SignalData }>>>;
  callStateRef: MutableRefObject<CallState | null>;
  setConversations: Setter<Conversation[]>; setMessageStore: Setter<MessageStore>;
  setAnimatedMessageIds: Setter<string[]>; setTypingUser: Setter<User | null>;
  setIncomingCall: Setter<IncomingCall | null>; setRingtoneMuted: Setter<boolean>;
  setCallState: Setter<CallState | null>; setCallError: Setter<string>;
  setServers: Setter<Server[]>; setActiveServerId: Setter<number | null>;
  setActiveChannelId: Setter<number | null>; setShowMembersPanel: Setter<boolean>;
  setMode: Setter<WorkspaceMode>; setChannelMessages: Setter<ChannelMessageStore>;
  setPinnedMessages: Setter<Array<Message | ChannelMessage>>;
  ensureGroupPeers: (conversationId: number, acceptedParticipants: number[]) => void;
  endCall: (notify?: boolean) => void; activeChannelId: number | null;
};
