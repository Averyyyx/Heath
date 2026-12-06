import { useMemo, useRef, useState } from 'react';
import { type SignalData } from 'simple-peer';
import { AnimatePresence, motion } from 'framer-motion';
import type { Socket } from 'socket.io-client';
import type { ChannelMessage, Conversation, Message, Server, User } from '../types';
import { useMessengerSocketEvents, type CallState, type IncomingCall } from '../features/messenger/useMessengerSocketEvents';
import type { MessageStore, ChannelMessageStore } from '../features/messenger/message-store';
import { useMessengerCalls } from '../features/messenger/useMessengerCalls';
import { useMessengerMessageActions } from '../features/messenger/useMessengerMessageActions';
import { DirectMessagesView } from '../features/messenger/DirectMessagesView';
import { ServerWorkspaceView } from '../features/messenger/ServerWorkspaceView';
import type { ReplyTarget } from '../features/messenger/DirectMessagesView.types';
import { useActiveChannelAccess } from '../features/server-channels/useActiveChannelAccess';
import { useMessengerWorkspaceData } from '../features/messenger/useMessengerWorkspaceData';
import { useMessengerCallEffects } from '../features/messenger/useMessengerCallEffects';
import { useMessengerReadReceipts } from '../features/messenger/useMessengerReadReceipts';
import { useMessengerSearch } from '../features/messenger/useMessengerSearch';
import { useMessengerComposer } from '../features/messenger/useMessengerComposer';
import { useMessengerNavigationEffects } from '../features/messenger/useMessengerNavigationEffects';
import { MessageContextMenu, type MessageContext } from '../features/messenger/MessageContextMenu';
import { IncomingCallModal } from '../features/messenger/IncomingCallModal';
import { CreateServerModal } from './messenger/CreateServerModal';
import { motionTransition } from '../lib/motion';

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
  const [messageContext, setMessageContext] = useState<MessageContext>(null);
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

  const {
    fetchConversations, fetchServers, loadMessages, loadOlderMessages,
    loadChannelMessages, loadOlderChannelMessages, messagePages, channelPages
  } = useMessengerWorkspaceData({
    user, openConversationId, openServerId, activeConversationId, activeServerId,
    setConversations, setActiveConversationId, setServers, setActiveServerId,
    setMessageStore, setLoadingMessages, setChannelMessages, setLoadingChannelMessages
  });
  const { insertCodeBlock } = useMessengerComposer({
    composerRef, channelComposerRef, composerText, channelComposer, setComposerText, setChannelComposer
  });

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
  useMessengerCallEffects({
    callState, callStateRef, conversations, pendingIncomingCall, openConversationId,
    incomingCall, setIncomingCall, pendingIncomingSignalRef, socketRef,
    onIncomingCallHandled, ringtoneMuted, setCallError, endCall
  });

  const activeConversation = useMemo(
    () => conversations.find((conversation) => conversation.id === activeConversationId) || null,
    [conversations, activeConversationId]
  );

  const activeMessages = activeConversationId ? messageStore[activeConversationId] || [] : [];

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

  useMessengerNavigationEffects({
    openConversationId, openServerId, openChannelId, activeConversationId, activeServerId,
    activeChannelId, activeServer, editingMessageId, fetchConversations, fetchServers,
    loadMessages, loadChannelMessages, socketRef, previousChannelRef, setMode,
    setActiveConversationId, setActiveServerId, setActiveChannelId,
    setEditingChannelMessageId, setChannelComposer, setReplyingTo, setPinnedPanelOpen,
    setPinnedMessages, setEditingMessageId, setComposerText, setUploadFile
  });

  useActiveChannelAccess(activeServerId, activeChannelId, activeChannel, setActiveChannelId, setChannelMessages);

  useMessengerReadReceipts({
    activeMessages, activeConversationId, isActive, lastReadSentRef,
    mode, activeServerId, activeChannelId, activeChannelMessages, lastChannelReadSentRef
  });
  const { messageSearchResults } = useMessengerSearch({
    isActive, messageSearchOpen, setMessageSearchOpen, messageSearchQuery,
    activeChannel, activeChannelMessages, activeMessages, openMessageId,
    mode, activeConversationId, activeServerId, activeChannelId
  });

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
    setMessageContext, setMessageSearchOpen, setReplyingTo, setEditingMessageId, setEditingChannelMessageId,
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
          openMessageId={openMessageId ?? null}
          messageHistoryReady={activeConversationId ? Boolean(messagePages[activeConversationId]) : false}
          setActiveConversationId={setActiveConversationId}
          activeConversation={activeConversation}
          user={user}
          fetchConversations={fetchConversations}
          setMessageSearchOpen={setMessageSearchOpen}
          setMessageSearchQuery={setMessageSearchQuery}
          messageSearchOpen={messageSearchOpen}
          messageSearchQuery={messageSearchQuery}
          messageSearchResults={messageSearchResults}
          jumpToSearchResult={jumpToSearchResult}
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
          hasMoreMessages={activeConversationId ? messagePages[activeConversationId]?.hasMore === true : false}
          loadingOlderMessages={activeConversationId ? messagePages[activeConversationId]?.loadingOlder === true : false}
          onLoadOlderMessages={() => activeConversationId ? loadOlderMessages(activeConversationId) : Promise.resolve(false)}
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
          openMessageId={openMessageId ?? null}
          channelHistoryReady={activeChannelId ? Boolean(channelPages[activeChannelId]) : false}
          setActiveChannelId={setActiveChannelId}
          onOpenSettings={onOpenSettings}
          onEditChannel={onEditChannel}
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
          hasMoreChannelMessages={activeChannelId ? channelPages[activeChannelId]?.hasMore === true : false}
          loadingOlderChannelMessages={activeChannelId ? channelPages[activeChannelId]?.loadingOlder === true : false}
          onLoadOlderChannelMessages={() => activeServerId && activeChannelId
            ? loadOlderChannelMessages(activeServerId, activeChannelId)
            : Promise.resolve(false)}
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

      <MessageContextMenu
        context={messageContext}
        currentUserId={user.id}
        onClose={() => setMessageContext(null)}
        onToggleReaction={toggleMessageReaction}
        onTogglePin={toggleMessagePin}
        onReply={beginReplyMessage}
        onEdit={beginEditMessage}
        onDelete={deleteMessage}
      />
      <IncomingCallModal
        incomingCall={incomingCall}
        callState={callState}
        ringtoneMuted={ringtoneMuted}
        setRingtoneMuted={setRingtoneMuted}
        backdropRef={incomingCallBackdropRef}
        onReject={rejectIncomingCall}
        onAccept={acceptIncomingCall}
      />
      <AnimatePresence>
      {showCreateServer && (
        <motion.div key="create-server-dialog" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={motionTransition('normal', 'out')}>
          <CreateServerModal
            status={serverModalStatus}
            onClose={() => {
              setShowCreateServer(false);
              setServerModalStatus({ type: 'idle' });
            }}
            onSubmit={handleCreateServer}
          />
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
}
