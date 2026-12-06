import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { AnimatePresence } from 'framer-motion';
import { MessageCircle, Search, Pin, Phone, Monitor, X, Paperclip, Code, SendHorizontal, Image as ImageIcon } from 'lucide-react';
import { Avatar } from '../../components/Avatar';
import { Button, Input, Textarea } from '../../components/ui';
import { CallOverlay } from '../../components/messenger/CallOverlay';
import { GroupConversationActions } from '../../components/messenger/GroupConversationActions';
import {
  getMessageDayKey,
  getMessageDayLabel,
  MessageReactions,
  MessageReplyPreview,
  MessageContent,
  AttachmentPreview
} from '../../components/messenger/MessageComponents';
import type { DirectMessagesViewProps } from './DirectMessagesView.types';
import { useVirtualizedList } from '../../lib/useVirtualizedList';

const getDirectMessageKey = (message: { id: number }) => message.id;

export function DirectMessagesView({
  showConversationList, onFindFriends, conversations, activeConversationId, openMessageId, messageHistoryReady,
  setActiveConversationId, activeConversation, user, fetchConversations,
  setMessageSearchOpen, setMessageSearchQuery, pinnedPanelOpen, togglePinnedPanel,
  startCall, callState, endCall, shareScreen, toggleCamera, micMuted, onToggleMic,
  audioOutputId, deafened, pinnedMessages, setPinnedPanelOpen, messageSearchOpen,
  messageSearchQuery, messageSearchResults, jumpToSearchResult, loadingMessages,
  hasMoreMessages, loadingOlderMessages, onLoadOlderMessages,
  activeMessages, animatedMessageIds, openMessageMenu, toggleMessageReaction,
  typingUser, callError, replyingTo, setReplyingTo, editingMessageId,
  setEditingMessageId, setComposerText, composerText, setUploadFile, uploadFile,
  composerRef, insertCodeBlock, sendTyping, handleSendMessage
}: DirectMessagesViewProps) {
    const messageStreamRef = useRef<HTMLDivElement>(null);
    const previousScrollHeightRef = useRef<number | null>(null);
    const activeConversationIdRef = useRef(activeConversationId);
    activeConversationIdRef.current = activeConversationId;
    const processedOpenMessageRef = useRef<string | null>(null);
    const activeMessagesRef = useRef(activeMessages);
    const hasMoreMessagesRef = useRef(hasMoreMessages);
    const loadingOlderMessagesRef = useRef(loadingOlderMessages);
    const onLoadOlderMessagesRef = useRef(onLoadOlderMessages);
    activeMessagesRef.current = activeMessages;
    hasMoreMessagesRef.current = hasMoreMessages;
    loadingOlderMessagesRef.current = loadingOlderMessages;
    onLoadOlderMessagesRef.current = onLoadOlderMessages;
    const virtualMessages = useVirtualizedList(activeMessages, messageStreamRef, getDirectMessageKey, 112, 8, 2, activeConversation?.id ?? null);
    const lastOwnMessageIndex = useMemo(
      () => activeMessages.reduce((last, message, index) => message.author.id === user.id ? index : last, -1),
      [activeMessages, user.id]
    );

    useLayoutEffect(() => {
      const previousHeight = previousScrollHeightRef.current;
      const stream = messageStreamRef.current;
      if (previousHeight !== null && stream) {
        stream.scrollTop += stream.scrollHeight - previousHeight;
        virtualMessages.syncScroll();
        previousScrollHeightRef.current = null;
      }
    }, [activeMessages.length]);

    useLayoutEffect(() => {
      previousScrollHeightRef.current = null;
      if (loadingMessages) return;
      const stream = messageStreamRef.current;
      if (stream) {
        stream.scrollTop = stream.scrollHeight;
        virtualMessages.syncScroll();
      }
    }, [activeConversationId, loadingMessages]);

    const scrollToMessage = useCallback(async (messageId: number) => {
      const requestedConversationId = activeConversationIdRef.current;
      let index = activeMessagesRef.current.findIndex((message) => message.id === messageId);
      while (index < 0 && hasMoreMessagesRef.current) {
        if (activeConversationIdRef.current !== requestedConversationId) return;
        if (loadingOlderMessagesRef.current) {
          await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
        } else {
          const loaded = await onLoadOlderMessagesRef.current();
          if (!loaded) {
            await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
            if (!loadingOlderMessagesRef.current) break;
          }
        }
        await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
        index = activeMessagesRef.current.findIndex((message) => message.id === messageId);
      }
      if (index < 0 || activeConversationIdRef.current !== requestedConversationId) return;
      virtualMessages.scrollToIndex(index);
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      document.getElementById(`hr-message-${messageId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, [virtualMessages.scrollToIndex]);

    useEffect(() => {
      processedOpenMessageRef.current = null;
    }, [activeConversationId]);

    useEffect(() => {
      if (!openMessageId) {
        processedOpenMessageRef.current = null;
        return;
      }
      const requestKey = `${activeConversationId ?? 'none'}:${openMessageId}`;
      if (loadingMessages || !messageHistoryReady || !activeMessages.length || processedOpenMessageRef.current === requestKey) return;
      processedOpenMessageRef.current = requestKey;
      void scrollToMessage(openMessageId);
    }, [openMessageId, activeConversationId, activeMessages.length, messageHistoryReady, loadingMessages, scrollToMessage]);

    function handleJumpToSearchResult(messageId: number) {
      void scrollToMessage(messageId).then(() => jumpToSearchResult(messageId));
    }

    function handleMessageStreamScroll() {
      const stream = messageStreamRef.current;
      if (!stream || stream.scrollTop > 80 || !hasMoreMessages || loadingOlderMessages || loadingMessages) return;
      previousScrollHeightRef.current = stream.scrollHeight;
      void onLoadOlderMessages().then((loaded) => {
        if (!loaded) previousScrollHeightRef.current = null;
      });
    }

    useEffect(() => {
      const stream = messageStreamRef.current;
      if (!stream || stream.scrollHeight > stream.clientHeight + 80 || !hasMoreMessages || loadingOlderMessages || loadingMessages) return;
      previousScrollHeightRef.current = stream.scrollHeight;
      void onLoadOlderMessages().then((loaded) => {
        if (!loaded) previousScrollHeightRef.current = null;
      });
    }, [activeMessages.length, hasMoreMessages, loadingOlderMessages, loadingMessages, onLoadOlderMessages]);

    return (
      <div className={'workspace-grid ' + (showConversationList ? '' : 'embedded-dm')}>
        <aside className="conversation-list">
          <header>
            <h3><MessageCircle size={16} />Диалоги</h3>
            {onFindFriends && <button type="button" className="ghost subtle" onClick={onFindFriends}>Найти людей</button>}
          </header>
          <div className="conversation-items">
            {conversations.length === 0 && <p className="muted">Нет диалогов — добавьте друзей.</p>}
            {conversations.map((conversation) => (
              <button
                key={conversation.id}
                className={`conversation-item ${conversation.id === activeConversationId ? 'active' : ''}`}
                onClick={() => setActiveConversationId(conversation.id)}
              >
                <Avatar user={conversation.counterpart} size={36} showStatus />
                <div>
                  <p>{conversation.title}</p>
                  <small>
                    {new Date(conversation.updated_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                  </small>
                </div>
              </button>
            ))}
          </div>
        </aside>
        <section className="chat-window">
          {!activeConversation && <p className="muted">Выберите диалог, чтобы начать общение.</p>}
          {activeConversation && (
            <>
              <header className="chat-header">
                <div className="title">
                  <MessageCircle size={15} />
                  {activeConversation.title}
                </div>
                <div className="chat-actions">
                  {activeConversation.type === 'group' && <GroupConversationActions key={activeConversation.id} conversation={activeConversation} currentUserId={user.id} onUpdated={fetchConversations} onLeft={() => { setActiveConversationId(null); void fetchConversations(); }} />}
                  <Button type="button" variant="ghost" size="sm" className="chat-action" onClick={() => { setMessageSearchOpen(true); setMessageSearchQuery(''); }} data-tooltip="Поиск по сообщениям (Ctrl+F)" aria-label="Поиск по сообщениям"><Search size={16} />Поиск</Button>
                  <Button type="button" variant="ghost" size="sm" className={pinnedPanelOpen ? 'active chat-action' : 'chat-action'} onClick={() => void togglePinnedPanel('dm')} data-tooltip="Закреплённые сообщения"><Pin size={16} />Закреплённые</Button>
                  <Button type="button" variant="ghost" size="sm" className="chat-action" onClick={() => startCall(activeConversation.id, { initiator: true }, 'audio')}>
                    <Phone size={16} />Голос
                  </Button>
                  <Button type="button" variant="ghost" size="sm" className="chat-action" onClick={() => startCall(activeConversation.id, { initiator: true }, 'video')}>
                    <Monitor size={16} />Видео
                  </Button>
                </div>
              </header>
              {pinnedPanelOpen && <div className="pinned-messages-panel">
                <strong>Закреплённые сообщения</strong>
                {pinnedMessages.length ? pinnedMessages.map((pin) => <button className="pinned-message-item" key={pin.id} type="button" onClick={() => { setPinnedPanelOpen(false); void scrollToMessage(pin.id); }}>
                  <span>{pin.author.display_name || pin.author.username}{pin.author.is_banned && <small className="message-author-restricted">Заблокирован</small>}</span><small>{pin.content || 'Вложение'}</small>
                </button>) : <p>Пока ничего не закреплено.</p>}
              </div>}
              <AnimatePresence>
              {callState?.conversationId === activeConversation.id && <CallOverlay
                state={callState}
                peer={activeConversation.counterpart || activeConversation.participants.find((participant) => participant.id !== user.id) || null}
                currentUser={user}
                micMuted={micMuted}
                onToggleMic={onToggleMic}
                onHangUp={endCall}
                onShareScreen={shareScreen}
                onToggleCamera={toggleCamera}
                audioOutputId={audioOutputId}
                deafened={deafened}
                participants={activeConversation.participants}
              />}
              </AnimatePresence>
              {messageSearchOpen && <div className="message-search-panel">
                <div className="message-search-input-wrap">
                  <Search size={15} />
                  <Input autoFocus value={messageSearchQuery} onChange={(event) => setMessageSearchQuery(event.target.value)}
                    placeholder="Поиск по сообщениям и авторам…" aria-label="Поиск по сообщениям" />
                  <button type="button" className="ghost-icon" onClick={() => setMessageSearchOpen(false)} aria-label="Закрыть поиск"><X size={15} /></button>
                </div>
                {messageSearchQuery.trim() && <div className="message-search-results">
                  {messageSearchResults.length ? messageSearchResults.map((message) => (
                    <button className="message-search-result" key={message.id} type="button" onClick={() => handleJumpToSearchResult(message.id)}>
                      <strong>{message.author.display_name || message.author.username}</strong>{message.author.is_banned && <small className="message-author-restricted">Заблокирован</small>}
                      <span>{message.content || 'Вложение'}</span>
                      <time>{new Date(message.created_at).toLocaleDateString('ru-RU')}</time>
                    </button>
                  )) : <p>Ничего не найдено в загруженной истории.</p>}
                </div>}
              </div>}
              <div className="message-stream virtualized-message-stream" ref={messageStreamRef} onScroll={handleMessageStreamScroll}>
                {loadingMessages && <p className="muted">Загружаем…</p>}
                {loadingOlderMessages && <span className="message-history-loading" role="status">Загружаем предыдущие сообщения…</span>}
                {!loadingMessages && <>
                  <div className="virtual-message-spacer" aria-hidden="true" style={{ height: virtualMessages.topPadding }} />
                  {activeMessages.slice(virtualMessages.startIndex, virtualMessages.endIndex).map((message, visibleIndex) => {
                    const index = virtualMessages.startIndex + visibleIndex;
                    const previous = activeMessages[index - 1];
                    const grouped = Boolean(previous && previous.author.id === message.author.id &&
                      new Date(message.created_at).getTime() - new Date(previous.created_at).getTime() < 5 * 60 * 1000);
                    const authorName = message.author.display_name || message.author.username;
                    const dayChanged = !previous || getMessageDayKey(previous.created_at) !== getMessageDayKey(message.created_at);
                    return (
                      <div key={message.id} className="virtual-message-item" data-virtual-key={message.id} ref={virtualMessages.getRowRef(message.id)}>
                        {dayChanged && <div className="message-day-divider"><span>{getMessageDayLabel(message.created_at)}</span></div>}
                        <article id={`hr-message-${message.id}`} className={`message-row ${grouped ? 'grouped' : ''} ${animatedMessageIds.includes(`dm:${message.id}`) ? 'message-arrived' : ''}`}
                          onContextMenu={(event) => openMessageMenu(event, message, 'dm')}>
                          {grouped ? <span className="message-avatar-spacer" /> : <Avatar user={message.author} size={34} />}
                          <div className="message-body">
                            {!grouped && <header><strong>{authorName}</strong>{message.author.is_banned && <small className="message-author-restricted" role="status">Заблокирован</small>}<time className="message-time" data-tooltip={new Date(message.created_at).toLocaleString('ru-RU')}>{new Date(message.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></header>}
                            {message.reply_to && <MessageReplyPreview replyTo={message.reply_to} onClick={() => void scrollToMessage(message.reply_to!.id)} />}
                            {message.content && <MessageContent content={message.content} />}
                            {message.edited_at && <small className="message-edited-label">изменено</small>}
                            {message.pin && <small className="message-pinned-label"><Pin size={11} />Закреплено</small>}
                            {message.attachment && <AttachmentPreview attachment={message.attachment} />}
                            <MessageReactions reactions={message.reactions || []} userId={user.id} onToggle={(emoji) => void toggleMessageReaction(message, 'dm', emoji)} />
                            {activeConversation?.type === 'dm' && message.author.id === user.id && index === lastOwnMessageIndex &&
                              (activeConversation.participants.find((participant) => participant.id !== user.id)?.last_read_message_id || 0) >= message.id &&
                              <small className="message-read-receipt">Прочитано</small>}
                            {activeConversation?.type === 'dm' && message.author.id === user.id && index === lastOwnMessageIndex && ((activeConversation.participants.find((participant) => participant.id !== user.id)?.last_read_message_id || 0) < message.id) && <small className="message-delivery-state">{(message.delivery?.delivered_count || 0) > 0 ? `Доставлено ${message.delivery?.delivered_count}/${message.delivery?.recipient_count}` : 'Отправлено'}</small>}
                          </div>
                        </article>
                      </div>
                    );
                  })}
                  <div className="virtual-message-spacer" aria-hidden="true" style={{ height: virtualMessages.bottomPadding }} />
                </>}
              </div>
              {typingUser && <div className="typing-indicator">{typingUser.display_name || typingUser.username} печатает…</div>}
              {callError && <p className="status error call-error">{callError}</p>}
              {replyingTo?.kind === 'dm' && (
                <div className="composer-editing-banner composer-replying-banner">
                  <span>Ответ для {replyingTo.message.author.display_name || replyingTo.message.author.username}{replyingTo.message.author.is_banned && <small className="message-author-restricted">Заблокирован</small>}: {replyingTo.message.content || 'Вложение'}</span>
                  <button type="button" className="link" onClick={() => setReplyingTo(null)}>Отмена</button>
                </div>
              )}
              <div className={`composer ${editingMessageId !== null ? 'editing' : ''}`}>
                {editingMessageId !== null && (
                  <div className="composer-editing-banner">
                    <span>Редактирование сообщения</span>
                    <button type="button" className="link" onClick={() => { setEditingMessageId(null); setComposerText(''); }}>Отмена</button>
                  </div>
                )}
                <label className="file-pill">
                  <Paperclip size={16} />
                  <Input
                    type="file"
                    hidden
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) setUploadFile(file);
                    }}
                  />
                </label>
                <button type="button" className="composer-code-button" data-tooltip="Вставить блок кода" aria-label="Вставить блок кода" onClick={() => insertCodeBlock(false)}><Code size={16} /></button>
                <Textarea
                  ref={composerRef}
                  placeholder="Напишите сообщение..."
                  value={composerText}
                  onChange={(event) => { setComposerText(event.target.value); sendTyping(Boolean(event.target.value.trim())); }}
                  onBlur={() => sendTyping(false)}
                  onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void handleSendMessage(); } }}
                  onPaste={(event) => { const file = Array.from(event.clipboardData.files)[0]; if (file) { event.preventDefault(); setUploadFile(file); } }}
                  rows={1}
                />
                <button className="primary tiny" onClick={handleSendMessage}>
                  <SendHorizontal size={16} />
                </button>
              </div>
              {uploadFile && (
                <div className="upload-preview">
                  <ImageIcon size={16} />
                  <span>{uploadFile.name}</span>
                  <button className="link" onClick={() => setUploadFile(null)}>
                    Удалить
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    );
}
