import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { type SignalData } from 'simple-peer';
import { Copy, Link as LinkIcon, Monitor, Pencil, Pin, Phone, PhoneOff, MessageCircle, X } from 'lucide-react';
import type { Socket } from 'socket.io-client';
import { playHearthSound, startHearthOutgoingTone, startHearthRingtone } from '../lib/sounds';
import type { ChannelMessage, Conversation, Message, Server, User } from '../types';
import { apiFetch } from '../lib/api';
import { Avatar } from './Avatar';
import { useMessengerSocketEvents, type CallState, type IncomingCall, type MessageStore, type ChannelMessageStore } from '../features/messenger/useMessengerSocketEvents';
import { useMessengerCalls } from '../features/messenger/useMessengerCalls';
import { useMessengerMessageActions } from '../features/messenger/useMessengerMessageActions';
import { DirectMessagesView } from '../features/messenger/DirectMessagesView';
import { ServerWorkspaceView } from '../features/messenger/ServerWorkspaceView';
import type { ReplyTarget } from '../features/messenger/DirectMessagesView.types';
import { useActiveChannelAccess } from '../features/server-channels/useActiveChannelAccess';
import { CreateServerModal } from './messenger/CreateServerModal';

async function copyText(value: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    const field = document.createElement('textarea');
    field.value = value;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    document.execCommand('copy');
    field.remove();
  }
}

type WorkspaceMode = 'servers' | 'friends';

type MessengerWorkspaceProps = {
  user: User;
  openConversationId?: number | null;
  openServerId?: number | null;
  openChannelId?: number | null;
  openMessageId?: number | null;
  embedded?: boolean;
  isActive?: boolean;
  showConversationList?: boolean;
  showChannelSidebar?: boolean;
  micMuted?: boolean;
  onToggleMic?: () => void;
  deafened?: boolean;
  audioInputId?: string;
  audioOutputId?: string;
  videoInputId?: string;
  pendingIncomingCall?: IncomingCall | null;
  onIncomingCallHandled?: () => void;
  onOpenSettings?: () => void;
  onEditChannel?: () => void;
  onFindFriends?: () => void;
  initialMode?: WorkspaceMode;
};

type Status = { type: 'idle' | 'loading' | 'success' | 'error'; message?: string };


export function MessengerWorkspace({
  user,
  openConversationId = null,
  openServerId = null,
  openChannelId = null,
  openMessageId = null,
  embedded = false,
  isActive = true,
  showConversationList = true,
  showChannelSidebar = true,
  micMuted = false,
  onToggleMic,
  deafened = false,
  audioInputId = '',
  audioOutputId = '',
  videoInputId = '',
  pendingIncomingCall = null,
  onIncomingCallHandled,
  onOpenSettings,
  onEditChannel,
  onFindFriends,
  initialMode = 'servers',
}: MessengerWorkspaceProps) {
  const [mode, setMode] = useState<WorkspaceMode>(initialMode);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null);
  const [messageStore, setMessageStore] = useState<MessageStore>({});
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [typingUser, setTypingUser] = useState<User | null>(null);
  const [animatedMessageIds, setAnimatedMessageIds] = useState<string[]>([]);
  const [callError, setCallError] = useState('');
  const [composerText, setComposerText] = useState('');
  const [editingMessageId, setEditingMessageId] = useState<number | null>(null);
  const [editingChannelMessageId, setEditingChannelMessageId] = useState<number | null>(null);
  const [replyingTo, setReplyingTo] = useState<ReplyTarget>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  const [servers, setServers] = useState<Server[]>([]);
  const [activeServerId, setActiveServerId] = useState<number | null>(null);
  const [activeChannelId, setActiveChannelId] = useState<number | null>(null);
  const [channelMessages, setChannelMessages] = useState<ChannelMessageStore>({});
  const [loadingChannelMessages, setLoadingChannelMessages] = useState(false);
  const [channelComposer, setChannelComposer] = useState('');
  const [channelUpload, setChannelUpload] = useState<File | null>(null);
  const [showCreateServer, setShowCreateServer] = useState(false);
  const [serverModalStatus, setServerModalStatus] = useState<Status>({ type: 'idle' });

  const socketRef = useRef<Socket | null>(null);
  const activeServerIdRef = useRef<number | null>(null);
  const incomingCallBackdropRef = useRef<HTMLDivElement>(null);
  const [callState, setCallState] = useState<CallState | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCall | null>(null);
  const [ringtoneMuted, setRingtoneMuted] = useState(false);
  const [showMembersPanel, setShowMembersPanel] = useState(false);
  const [messageContext, setMessageContext] = useState<{ x: number; y: number; message: Message | ChannelMessage; kind: 'dm' | 'channel' } | null>(null);
  const [messageSearchOpen, setMessageSearchOpen] = useState(false);
  const [messageSearchQuery, setMessageSearchQuery] = useState('');
  const [pinnedPanelOpen, setPinnedPanelOpen] = useState(false);
  const [pinnedMessages, setPinnedMessages] = useState<Array<Message | ChannelMessage>>([]);
  const pendingIncomingSignalRef = useRef<SignalData | null>(null);
  const awaitingCallAcceptRef = useRef<number | null>(null);
  const queuedCallSignalsRef = useRef<SignalData[]>([]);
  const pendingGroupSignalsRef = useRef<Record<number, Array<{ from: number; payload: SignalData }>>>({});
  const callStateRef = useRef<CallState | null>(null);
  const previousChannelRef = useRef<number | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const lastTypingSentRef = useRef(0);
  const lastReadSentRef = useRef<Record<number, number>>({});
  const lastChannelReadSentRef = useRef<Record<number, number>>({});
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const channelComposerRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  useEffect(() => {
    setEditingChannelMessageId(null);
    setChannelComposer('');
    setReplyingTo(null);
    setPinnedPanelOpen(false);
    setPinnedMessages([]);
  }, [activeChannelId]);

  const callWasActiveRef = useRef(false);
  useEffect(() => {
    if (callState) {
      callWasActiveRef.current = true;
      const conversation = conversations.find((item) => item.id === callState.conversationId);
      const isGroupCall = Boolean(callState.group || conversation?.type === 'group' || (conversation?.participants?.length || 0) > 2);
      window.dispatchEvent(new CustomEvent('hearth-call-state', { detail: {
        active: true, conversationId: callState.conversationId,
        title: isGroupCall ? conversation?.title || 'Групповой звонок' : conversation?.counterpart?.display_name || conversation?.counterpart?.username || 'Личный звонок',
        group: isGroupCall,
        startedAt: callState.startedAt
      } }));
    } else if (callWasActiveRef.current) {
      callWasActiveRef.current = false;
      window.dispatchEvent(new CustomEvent('hearth-call-state', { detail: { active: false } }));
    }
  }, [callState, conversations]);

  useEffect(() => {
    if (!pendingIncomingCall || pendingIncomingCall.conversationId !== openConversationId) return;
    setIncomingCall(pendingIncomingCall);
    pendingIncomingSignalRef.current = null;
  }, [pendingIncomingCall, openConversationId]);

  useEffect(() => {
    fetchConversations();
    fetchServers();
  }, []);

  // Внешняя команда «открыть диалог»: подгружаем список (диалог мог быть только что создан)
  // и делаем его активным в разделе личных сообщений.
  useEffect(() => {
    if (!openConversationId) return;
    setMode('friends');
    setActiveConversationId(openConversationId);
    fetchConversations();
  }, [openConversationId]);

  useEffect(() => {
    if (!openServerId) return;
    setMode('servers');
    setActiveServerId(openServerId);
  }, [openServerId]);

  useEffect(() => {
    if (!openChannelId) return;
    setMode('servers');
    setActiveChannelId(openChannelId);
  }, [openChannelId]);

  const {
    ensureGroupPeers, startCall, acceptIncomingCall, rejectIncomingCall,
    endCall, toggleCamera, shareScreen
  } = useMessengerCalls({
    user, conversations, socketRef, callState, setCallState, callStateRef,
    incomingCall, setIncomingCall, pendingIncomingSignalRef, awaitingCallAcceptRef,
    queuedCallSignalsRef, pendingGroupSignalsRef, setCallError, micMuted,
    audioInputId, videoInputId, onIncomingCallHandled
  });
  useMessengerSocketEvents({
    user, activeConversationId, incomingCall, onIncomingCallHandled, conversations,
    socketRef, activeServerIdRef, pendingIncomingSignalRef, awaitingCallAcceptRef,
    queuedCallSignalsRef, pendingGroupSignalsRef, callStateRef,
    setConversations, setMessageStore, setAnimatedMessageIds, setTypingUser,
    setIncomingCall, setRingtoneMuted, setCallState, setCallError, setServers,
    setActiveServerId, setActiveChannelId, setShowMembersPanel, setMode,
    setChannelMessages, setPinnedMessages, ensureGroupPeers, endCall, activeChannelId
  });

  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        setMessageSearchOpen(true);
      }
      if (event.key === 'Escape' && messageSearchOpen) setMessageSearchOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isActive, messageSearchOpen]);

  useEffect(() => {
    if (!incomingCall) return;
    const conversationId = incomingCall.conversationId;
    const timeout = window.setTimeout(() => {
      socketRef.current?.emit('call:timeout', { conversationId });
      pendingIncomingSignalRef.current = null;
      setIncomingCall((current) => current?.conversationId === conversationId ? null : current);
      playHearthSound('call-ended');
      onIncomingCallHandled?.();
    }, 45000);
    return () => window.clearTimeout(timeout);
  }, [incomingCall?.conversationId]);

  useEffect(() => {
    if (!callState?.initiator || callState.remoteStream) return;
    const conversationId = callState.conversationId;
    const timeout = window.setTimeout(() => {
      const current = callStateRef.current;
      if (!current || current.conversationId !== conversationId || current.remoteStream) return;
      socketRef.current?.emit('call:timeout', { conversationId });
      setCallError('Нет ответа');
      endCall(false);
    }, 45000);
    return () => window.clearTimeout(timeout);
  }, [callState?.conversationId, callState?.initiator, Boolean(callState?.remoteStream)]);

  useEffect(() => {
    if (!incomingCall || ringtoneMuted) return;
    return startHearthRingtone();
  }, [incomingCall, ringtoneMuted]);

  useEffect(() => {
    if (!callState?.initiator || callState.remoteStream) return;
    return startHearthOutgoingTone();
  }, [callState?.conversationId, callState?.initiator, Boolean(callState?.remoteStream)]);

  useEffect(() => {
    if (!activeConversationId || !socketRef.current) return;
    socketRef.current.emit('conversation:join', activeConversationId);
    loadMessages(activeConversationId);
  }, [activeConversationId]);

  useEffect(() => {
    if (!activeServerId || !socketRef.current) return;
    socketRef.current.emit('server:join', activeServerId);
  }, [activeServerId]);

  useEffect(() => {
    if (!socketRef.current || !activeChannelId || !activeServerId) return;
    const socket = socketRef.current;
    socket.emit('channel:join', { serverId: activeServerId, channelId: activeChannelId });
    loadChannelMessages(activeServerId, activeChannelId);
    const previousChannel = previousChannelRef.current;
    previousChannelRef.current = activeChannelId;
    return () => {
      if (previousChannel) {
        socket.emit('channel:leave', previousChannel);
      }
    };
  }, [activeServerId, activeChannelId]);


  const activeConversation = useMemo(
    () => conversations.find((conversation) => conversation.id === activeConversationId) || null,
    [conversations, activeConversationId]
  );

  const activeMessages = activeConversationId ? messageStore[activeConversationId] || [] : [];

  useEffect(() => {
    setReplyingTo(null);
    setPinnedPanelOpen(false);
    setPinnedMessages([]);
  }, [activeConversationId]);

  useEffect(() => {
    if (editingMessageId === null) return;
    setEditingMessageId(null);
    setComposerText('');
    setUploadFile(null);
  }, [activeConversationId]);

  useEffect(() => {
    const latestMessage = activeMessages[activeMessages.length - 1];
    if (!activeConversationId || !isActive || !latestMessage) return;
    const previousReadId = lastReadSentRef.current[activeConversationId] || 0;
    if (latestMessage.id <= previousReadId) return;

    lastReadSentRef.current[activeConversationId] = latestMessage.id;
    void apiFetch(`/api/conversations/${activeConversationId}/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messageId: latestMessage.id })
    }).then((response) => {
      if (!response.ok && lastReadSentRef.current[activeConversationId] === latestMessage.id) {
        lastReadSentRef.current[activeConversationId] = previousReadId;
      }
    }).catch(() => {
      if (lastReadSentRef.current[activeConversationId] === latestMessage.id) {
        lastReadSentRef.current[activeConversationId] = previousReadId;
      }
    });
  }, [activeConversationId, activeMessages, isActive]);

  useEffect(() => {
    const element = composerRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = Math.min(element.scrollHeight, 192) + 'px';
  }, [composerText]);

  useEffect(() => {
    const element = channelComposerRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = Math.min(element.scrollHeight, 192) + 'px';
  }, [channelComposer]);

  function insertCodeBlock(channel = false) {
    const ref = channel ? channelComposerRef : composerRef;
    const setter = channel ? setChannelComposer : setComposerText;
    const current = channel ? channelComposer : composerText;
    const element = ref.current;
    const start = element?.selectionStart ?? current.length;
    const end = element?.selectionEnd ?? current.length;
    const selected = current.slice(start, end);
    const wrapper = ['```', selected, '```'].join('\n');
    const next = current.slice(0, start) + wrapper + current.slice(end);
    setter(next);
    window.requestAnimationFrame(() => {
      if (!element) return;
      element.focus();
      const caret = start + wrapper.length;
      element.setSelectionRange(caret, caret);
    });
  }
  const activeServer = useMemo(
    () => servers.find((server) => server.id === activeServerId) || null,
    [servers, activeServerId]
  );
  activeServerIdRef.current = activeServerId;
  const activeChannel = useMemo(
    () => activeServer?.channels.find((channel) => channel.id === activeChannelId) || null,
    [activeServer, activeChannelId]
  );
  const activeChannelMessages = activeChannelId ? channelMessages[activeChannelId] || [] : [];


  useActiveChannelAccess(activeServerId, activeChannelId, activeChannel, setActiveChannelId, setChannelMessages);

  useEffect(() => {
    const latestMessage = activeChannelMessages[activeChannelMessages.length - 1];
    if (mode !== 'servers' || !activeServerId || !activeChannelId || !isActive || !latestMessage) return;
    const previousReadId = lastChannelReadSentRef.current[activeChannelId] || 0;
    if (latestMessage.id <= previousReadId) return;
    lastChannelReadSentRef.current[activeChannelId] = latestMessage.id;
    void apiFetch(`/api/servers/${activeServerId}/channels/${activeChannelId}/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messageId: latestMessage.id })
    }).then((response) => {
      if (!response.ok && lastChannelReadSentRef.current[activeChannelId] === latestMessage.id) {
        lastChannelReadSentRef.current[activeChannelId] = previousReadId;
      }
    }).catch(() => {
      if (lastChannelReadSentRef.current[activeChannelId] === latestMessage.id) {
        lastChannelReadSentRef.current[activeChannelId] = previousReadId;
      }
    });
  }, [mode, activeServerId, activeChannelId, activeChannelMessages, isActive]);
  const messageSearchItems = useMemo(() => activeChannel ? activeChannelMessages : activeMessages, [activeChannel, activeChannelMessages, activeMessages]);
  const messageSearchResults = useMemo(() => {
    const query = messageSearchQuery.trim().toLocaleLowerCase('ru-RU');
    if (!query) return [];
    return messageSearchItems.filter((message) => `${message.author.display_name || message.author.username} ${message.content || ''}`.toLocaleLowerCase('ru-RU').includes(query)).slice(0, 20);
  }, [messageSearchItems, messageSearchQuery]);

  useEffect(() => {
    if (!openMessageId) return;
    const exists = activeMessages.some((message) => message.id === openMessageId)
      || activeChannelMessages.some((message) => message.id === openMessageId);
    if (!exists) return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(mode === 'friends' ? `hr-message-${openMessageId}` : `hr-channel-message-${openMessageId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [openMessageId, activeMessages.length, activeChannelMessages.length, mode, activeConversationId, activeServerId, activeChannelId]);

  useEffect(() => {
    if (!activeServer) return;
    const channels = activeServer.channels || [];
    const currentExists = channels.some((channel) => channel.id === activeChannelId);
    if (currentExists) return;
    const firstText = channels.find((channel) => channel.type === 'text');
    setActiveChannelId(firstText?.id ?? null);
  }, [activeServer, activeChannelId, openChannelId]);

  async function fetchConversations() {
    try {
      const response = await apiFetch('/api/conversations');
      if (!response.ok) throw new Error('Failed to load conversations');
      const data = await response.json();
      setConversations(data.conversations || []);
      if (openConversationId && data.conversations?.some((item: Conversation) => item.id === openConversationId)) {
        setActiveConversationId(openConversationId);
      } else if (!activeConversationId && data.conversations?.length) {
        setActiveConversationId(data.conversations[0].id);
      }
    } catch (error) {
      console.error(error);
    }
  }

  async function fetchServers() {
    try {
      const response = await apiFetch('/api/servers');
      if (!response.ok) throw new Error('Failed to load servers');
      const data = await response.json();
      const next = (data.servers || []) as Server[];
      setServers(next);
      if (openServerId && next.some((server) => server.id === openServerId)) {
        setActiveServerId(openServerId);
      } else if (!activeServerId && next.length > 0) {
        setActiveServerId(next[0].id);
      }
    } catch (error) {
      console.error(error);
    }
  }

  async function loadMessages(conversationId: number) {
    setLoadingMessages(true);
    try {
      const response = await apiFetch(`/api/conversations/${conversationId}/messages`);
      if (!response.ok) throw new Error('Failed to load messages');
      const data = await response.json();
      setMessageStore((prev) => ({ ...prev, [conversationId]: data.messages || [] }));
      const incomingIds = (data.messages || []).filter((message: Message) => message.author.id !== user.id).map((message: Message) => message.id);
      if (incomingIds.length) {
        void apiFetch(`/api/conversations/${conversationId}/delivered`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messageIds: incomingIds })
        }).catch(() => {});
      }
    } catch (error) {
      console.error(error);
    } finally {
      setLoadingMessages(false);
    }
  }

  async function loadChannelMessages(serverId: number, channelId: number) {
    setLoadingChannelMessages(true);
    try {
      const response = await apiFetch(`/api/servers/${serverId}/channels/${channelId}/messages`);
      if (!response.ok) throw new Error('Failed to load channel messages');
      const data = await response.json();
      setChannelMessages((prev) => ({ ...prev, [channelId]: data.messages || [] }));
    } catch (error) {
      console.error(error);
    } finally {
      setLoadingChannelMessages(false);
    }
  }



  const {
    toggleMessagePin, togglePinnedPanel, toggleMessageReaction, deleteMessage,
    jumpToSearchResult, beginReplyMessage, beginEditMessage, openMessageMenu,
    sendTyping, handleSendMessage, handleSendChannelMessage, handleCreateServer
  } = useMessengerMessageActions({
    user, activeConversationId, activeServerId, activeChannelId, activeChannel,
    pinnedPanelOpen, composerText, editingMessageId, editingChannelMessageId,
    replyingTo, uploadFile, channelComposer, channelUpload, socketRef,
    typingTimerRef, lastTypingSentRef, composerRef, channelComposerRef,
    setMessageStore, setChannelMessages, setPinnedMessages, setPinnedPanelOpen,
    setMessageContext, setReplyingTo, setEditingMessageId, setEditingChannelMessageId,
    setChannelUpload, setChannelComposer, setUploadFile, setComposerText,
    setAnimatedMessageIds, setServerModalStatus, setShowCreateServer, setServers,
    setActiveServerId
  });
  return (
    <div className={'workspace-shell ' + (embedded ? 'workspace-shell-embedded' : '')}>
      <div className="workspace-main">
        {mode === 'friends' ? <DirectMessagesView
          showConversationList={showConversationList}
          onFindFriends={onFindFriends}
          conversations={conversations}
          activeConversationId={activeConversationId}
          setActiveConversationId={setActiveConversationId}
          activeConversation={activeConversation}
          user={user}
          fetchConversations={fetchConversations}
          setMessageSearchOpen={setMessageSearchOpen}
          setMessageSearchQuery={setMessageSearchQuery}
          pinnedPanelOpen={pinnedPanelOpen}
          togglePinnedPanel={togglePinnedPanel}
          startCall={startCall}
          callState={callState}
          endCall={endCall}
          shareScreen={shareScreen}
          toggleCamera={toggleCamera}
          micMuted={micMuted}
          onToggleMic={onToggleMic}
          audioOutputId={audioOutputId}
          deafened={deafened}
          pinnedMessages={pinnedMessages}
          setPinnedPanelOpen={setPinnedPanelOpen}
          messageSearchOpen={messageSearchOpen}
          messageSearchQuery={messageSearchQuery}
          messageSearchResults={messageSearchResults}
          jumpToSearchResult={jumpToSearchResult}
          loadingMessages={loadingMessages}
          activeMessages={activeMessages}
          animatedMessageIds={animatedMessageIds}
          openMessageMenu={openMessageMenu}
          toggleMessageReaction={toggleMessageReaction}
          typingUser={typingUser}
          callError={callError}
          replyingTo={replyingTo}
          setReplyingTo={setReplyingTo}
          editingMessageId={editingMessageId}
          setEditingMessageId={setEditingMessageId}
          setComposerText={setComposerText}
          composerText={composerText}
          setUploadFile={setUploadFile}
          uploadFile={uploadFile}
          composerRef={composerRef}
          insertCodeBlock={insertCodeBlock}
          sendTyping={sendTyping}
          handleSendMessage={handleSendMessage}
        /> : <ServerWorkspaceView
          servers={servers}
          setShowCreateServer={setShowCreateServer}
          showChannelSidebar={showChannelSidebar}
          activeServer={activeServer}
          activeChannelId={activeChannelId}
          setActiveChannelId={setActiveChannelId}
          onOpenSettings={onOpenSettings}
          activeChannel={activeChannel}
          setMessageSearchOpen={setMessageSearchOpen}
          setMessageSearchQuery={setMessageSearchQuery}
          pinnedPanelOpen={pinnedPanelOpen}
          togglePinnedPanel={togglePinnedPanel}
          showMembersPanel={showMembersPanel}
          setShowMembersPanel={setShowMembersPanel}
          pinnedMessages={pinnedMessages}
          setPinnedPanelOpen={setPinnedPanelOpen}
          loadingChannelMessages={loadingChannelMessages}
          activeChannelMessages={activeChannelMessages}
          animatedMessageIds={animatedMessageIds}
          openMessageMenu={openMessageMenu}
          user={user}
          toggleMessageReaction={toggleMessageReaction}
          replyingTo={replyingTo}
          setReplyingTo={setReplyingTo}
          editingChannelMessageId={editingChannelMessageId}
          setEditingChannelMessageId={setEditingChannelMessageId}
          setChannelComposer={setChannelComposer}
          channelComposer={channelComposer}
          channelComposerRef={channelComposerRef}
          insertCodeBlock={insertCodeBlock}
          handleSendChannelMessage={handleSendChannelMessage}
          setChannelUpload={setChannelUpload}
          channelUpload={channelUpload}
          activeServerIdRef={activeServerIdRef}
        />}
      </div>


      {messageContext && (
        <div className="message-context-backdrop" onPointerDown={() => setMessageContext(null)}>
          <div className="hr-context-menu" style={{
            left: Math.min(messageContext.x, window.innerWidth - 220),
            top: Math.min(messageContext.y, window.innerHeight - 150)
          }} onPointerDown={(event) => event.stopPropagation()}>
            <div className="message-context-reactions" aria-label="Добавить реакцию">
              {['👍', '❤️', '😂', '😮', '😢', '🔥', '🎉', '👀'].map((emoji) => (
                <button className="reaction-picker-button" key={emoji} type="button" data-tooltip={`Добавить реакцию ${emoji}`} onClick={() => void toggleMessageReaction(messageContext.message, messageContext.kind, emoji)}>{emoji}</button>
              ))}
            </div>
            <button type="button" className="context-menu-action" onClick={() => void toggleMessagePin(messageContext.message, messageContext.kind)}>
              <Pin size={14} /><span>{messageContext.message.pin ? 'Открепить' : 'Закрепить'}</span>
            </button>
            <button type="button" className="context-menu-action" onClick={() => beginReplyMessage(messageContext.message, messageContext.kind)}>
              <MessageCircle size={14} /><span>Ответить</span>
            </button>
            <button type="button" className="context-menu-action" onClick={() => {
              const value = messageContext.message.content || messageContext.message.attachment?.name || '';
              void copyText(value);
              setMessageContext(null);
            }}><Copy size={14} /><span>Копировать текст</span></button>
            <button type="button" className="context-menu-action" onClick={() => {
              const message = messageContext.message;
              const link = messageContext.kind === 'dm' && 'conversation_id' in message
                ? `hearth://dm/${message.conversation_id}/message/${message.id}`
                : `hearth://channel/${(message as ChannelMessage).server_id}/${(message as ChannelMessage).channel_id}/message/${message.id}`;
              void copyText(link);
              setMessageContext(null);
            }}><LinkIcon /><span>Копировать ссылку</span></button>
            {messageContext.message.author.id === user.id && (
              <>
                {messageContext.message.content && (
                  <button type="button" className="context-menu-action" onClick={() => beginEditMessage(messageContext.message)}>
                    <Pencil size={14} /><span>Редактировать</span>
                  </button>
                )}
                <button type="button" className="danger" onClick={() => void deleteMessage(messageContext.message, messageContext.kind)}>
                  <X size={14} /><span>Удалить сообщение</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {incomingCall && (
        <motion.div ref={incomingCallBackdropRef} className="incoming-call-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.section className="incoming-call-card" role="dialog" aria-modal="true" aria-label="Входящий звонок"
            drag dragMomentum={false} dragElastic={0.04} dragConstraints={incomingCallBackdropRef}
            initial={{ opacity: 0, y: 18, scale: .92 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: .96 }} transition={{ type: 'spring', stiffness: 360, damping: 28 }}>
            <div className="incoming-call-avatar">
              <span className="incoming-call-pulse" />
              <Avatar user={incomingCall.user} size={88} showStatus />
            </div>
            <div className="incoming-call-copy">
              <strong>{incomingCall.user.display_name || incomingCall.user.username}</strong>
              <p>{incomingCall.groupTitle ? `${incomingCall.user.display_name || incomingCall.user.username} приглашает в звонок` : incomingCall.mediaType === 'video' ? 'Входящий видеозвонок' : 'Входящий голосовой звонок'}</p>
            </div>
            {incomingCall.mediaType === 'video' && <span className="incoming-call-video-label"><Monitor size={14} /> Видеозвонок</span>}
            {callState && <p className="incoming-call-busy-note">Вы уже в звонке. Принятие завершит текущий вызов.</p>}
            <button type="button" className="ringtone-toggle" onClick={() => setRingtoneMuted((value) => !value)}>
              {ringtoneMuted ? 'Включить звук звонка' : 'Отключить звук звонка'}
            </button>
            <div className="incoming-call-actions">
              <button type="button" className="call-reject" onClick={rejectIncomingCall} aria-label="Отклонить звонок" data-tooltip="Отклонить"><PhoneOff size={18} /><span>Отклонить</span></button>
              {incomingCall.mediaType === 'video' && <button type="button" className="call-accept call-accept-audio" onClick={() => void acceptIncomingCall('audio')} aria-label="Принять без видео" data-tooltip="Принять без видео"><Phone size={18} /><span>Без видео</span></button>}
              <button type="button" className="call-accept" onClick={() => void acceptIncomingCall()} aria-label="Принять звонок" data-tooltip={callState ? 'Принять и завершить текущий' : 'Принять'}><Phone size={18} /><span>Принять</span></button>
            </div>
          </motion.section>
        </motion.div>
      )}

      {showCreateServer && (
        <CreateServerModal
          status={serverModalStatus}
          onClose={() => {
            setShowCreateServer(false);
            setServerModalStatus({ type: 'idle' });
          }}
          onSubmit={handleCreateServer}
        />
      )}
    </div>
  );
}
