import { useCallback, useEffect, useLayoutEffect, useRef, type MouseEvent as ReactMouseEvent, type MutableRefObject } from 'react';
import { Plus, Hash, Search, Pin, Users, Settings, Paperclip, Code, SendHorizontal, Image as ImageIcon, X } from 'lucide-react';
import type { Channel, ChannelMessage, Message, Server, User } from '../../types';
import { Avatar } from '../../components/Avatar';
import { Button, Input, Textarea } from '../../components/ui';
import { ServerMemberManagement } from '../../components/messenger/ServerMemberManagement';
import { ServerSidebar, getMessageDayKey, getMessageDayLabel, MessageReactions, MessageReplyPreview, MessageContent, AttachmentPreview } from '../../components/messenger/MessageComponents';
import type { ReplyTarget } from './DirectMessagesView.types';
import { useVirtualizedList } from '../../lib/useVirtualizedList';

const getChannelMessageKey = (message: { id: number }) => message.id;

type ServerWorkspaceViewProps = {
  servers: Server[];
  setShowCreateServer: (show: boolean) => void;
  showChannelSidebar: boolean;
  activeServer: Server | null;
  activeChannelId: number | null;
  openMessageId: number | null;
  channelHistoryReady: boolean;
  setActiveChannelId: (id: number | null) => void;
  onOpenSettings?: () => void;
  onEditChannel?: () => void;
  activeChannel: Channel | null;
  setMessageSearchOpen: (open: boolean) => void;
  setMessageSearchQuery: (query: string) => void;
  messageSearchOpen: boolean;
  messageSearchQuery: string;
  messageSearchResults: Array<Message | ChannelMessage>;
  jumpToSearchResult: (messageId: number) => void;
  pinnedPanelOpen: boolean;
  togglePinnedPanel: (kind: 'dm' | 'channel') => Promise<void>;
  showMembersPanel: boolean;
  setShowMembersPanel: (show: boolean | ((current: boolean) => boolean)) => void;
  pinnedMessages: Array<Message | ChannelMessage>;
  setPinnedPanelOpen: (open: boolean) => void;
  loadingChannelMessages: boolean;
  hasMoreChannelMessages: boolean;
  loadingOlderChannelMessages: boolean;
  onLoadOlderChannelMessages: () => Promise<boolean>;
  activeChannelMessages: ChannelMessage[];
  animatedMessageIds: string[];
  openMessageMenu: (event: ReactMouseEvent, message: ChannelMessage, kind: 'dm' | 'channel') => void;
  user: User;
  toggleMessageReaction: (message: ChannelMessage, kind: 'dm' | 'channel', emoji: string) => Promise<void>;
  replyingTo: ReplyTarget;
  setReplyingTo: (target: ReplyTarget) => void;
  editingChannelMessageId: number | null;
  setEditingChannelMessageId: (id: number | null) => void;
  setChannelComposer: (value: string) => void;
  channelComposer: string;
  channelComposerRef: { current: HTMLTextAreaElement | null };
  insertCodeBlock: (channel?: boolean) => void;
  handleSendChannelMessage: () => Promise<void>;
  setChannelUpload: (file: File | null) => void;
  channelUpload: File | null;
  activeServerIdRef: MutableRefObject<number | null>;
};

export function ServerWorkspaceView({
  servers, setShowCreateServer, showChannelSidebar, activeServer, activeChannelId, openMessageId, channelHistoryReady,
  setActiveChannelId, onOpenSettings, onEditChannel, activeChannel, setMessageSearchOpen,
  setMessageSearchQuery, messageSearchOpen, messageSearchQuery, messageSearchResults, jumpToSearchResult,
  pinnedPanelOpen, togglePinnedPanel, showMembersPanel,
  setShowMembersPanel, pinnedMessages, setPinnedPanelOpen, loadingChannelMessages,
  hasMoreChannelMessages, loadingOlderChannelMessages, onLoadOlderChannelMessages,
  activeChannelMessages, animatedMessageIds, openMessageMenu, user,
  toggleMessageReaction, replyingTo, setReplyingTo, editingChannelMessageId,
  setEditingChannelMessageId, setChannelComposer, channelComposer,
  channelComposerRef, insertCodeBlock, handleSendChannelMessage, setChannelUpload,
  channelUpload, activeServerIdRef
}: ServerWorkspaceViewProps) {
    const messageStreamRef = useRef<HTMLDivElement>(null);
    const previousScrollHeightRef = useRef<number | null>(null);
    const activeChannelIdRef = useRef(activeChannelId);
    activeChannelIdRef.current = activeChannelId;
    const processedOpenMessageRef = useRef<string | null>(null);
    const activeChannelMessagesRef = useRef(activeChannelMessages);
    const hasMoreChannelMessagesRef = useRef(hasMoreChannelMessages);
    const loadingOlderChannelMessagesRef = useRef(loadingOlderChannelMessages);
    const onLoadOlderChannelMessagesRef = useRef(onLoadOlderChannelMessages);
    activeChannelMessagesRef.current = activeChannelMessages;
    hasMoreChannelMessagesRef.current = hasMoreChannelMessages;
    loadingOlderChannelMessagesRef.current = loadingOlderChannelMessages;
    onLoadOlderChannelMessagesRef.current = onLoadOlderChannelMessages;
    const virtualMessages = useVirtualizedList(activeChannelMessages, messageStreamRef, getChannelMessageKey, 112, 8, 2, activeChannel?.id ?? null);

    useLayoutEffect(() => {
      const previousHeight = previousScrollHeightRef.current;
      const stream = messageStreamRef.current;
      if (previousHeight !== null && stream) {
        stream.scrollTop += stream.scrollHeight - previousHeight;
        virtualMessages.syncScroll();
        previousScrollHeightRef.current = null;
      }
    }, [activeChannelMessages.length]);

    useLayoutEffect(() => {
      previousScrollHeightRef.current = null;
      if (loadingChannelMessages) return;
      const stream = messageStreamRef.current;
      if (stream) {
        stream.scrollTop = stream.scrollHeight;
        virtualMessages.syncScroll();
      }
    }, [activeServer?.id, activeChannelId, loadingChannelMessages]);

    const scrollToMessage = useCallback(async (messageId: number) => {
      const requestedServerId = activeServer?.id;
      const requestedChannelId = activeChannelIdRef.current;
      let index = activeChannelMessagesRef.current.findIndex((message) => message.id === messageId);
      while (index < 0 && hasMoreChannelMessagesRef.current) {
        if (activeServerIdRef.current !== requestedServerId || activeChannelIdRef.current !== requestedChannelId) return;
        if (loadingOlderChannelMessagesRef.current) {
          await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
        } else {
          const loaded = await onLoadOlderChannelMessagesRef.current();
          if (!loaded) {
            await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
            if (!loadingOlderChannelMessagesRef.current) break;
          }
        }
        await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
        index = activeChannelMessagesRef.current.findIndex((message) => message.id === messageId);
      }
      if (index < 0 || activeServerIdRef.current !== requestedServerId || activeChannelIdRef.current !== requestedChannelId) return;
      virtualMessages.scrollToIndex(index);
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      document.getElementById(`hr-channel-message-${messageId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, [activeServer?.id, activeChannelId, virtualMessages.scrollToIndex]);

    function handleJumpToSearchResult(messageId: number) {
      void scrollToMessage(messageId).then(() => jumpToSearchResult(messageId));
    }

    useEffect(() => {
      processedOpenMessageRef.current = null;
    }, [activeServer?.id, activeChannelId]);

    useEffect(() => {
      if (!openMessageId) {
        processedOpenMessageRef.current = null;
        return;
      }
      const requestKey = `${activeServer?.id ?? 'none'}:${activeChannelId ?? 'none'}:${openMessageId}`;
      if (loadingChannelMessages || !channelHistoryReady || !activeChannelMessages.length || processedOpenMessageRef.current === requestKey) return;
      processedOpenMessageRef.current = requestKey;
      void scrollToMessage(openMessageId);
    }, [openMessageId, activeServer?.id, activeChannelId, activeChannelMessages.length, channelHistoryReady, loadingChannelMessages, scrollToMessage]);

    function handleMessageStreamScroll() {
      const stream = messageStreamRef.current;
      if (!stream || stream.scrollTop > 80 || !hasMoreChannelMessages || loadingOlderChannelMessages || loadingChannelMessages || !activeChannelId || !activeServer) return;
      previousScrollHeightRef.current = stream.scrollHeight;
      void onLoadOlderChannelMessages().then((loaded) => {
        if (!loaded) previousScrollHeightRef.current = null;
      });
    }

    useEffect(() => {
      const stream = messageStreamRef.current;
      if (!stream || stream.scrollHeight > stream.clientHeight + 80 || !hasMoreChannelMessages || loadingOlderChannelMessages || loadingChannelMessages || !activeChannelId || !activeServer) return;
      previousScrollHeightRef.current = stream.scrollHeight;
      void onLoadOlderChannelMessages().then((loaded) => {
        if (!loaded) previousScrollHeightRef.current = null;
      });
    }, [activeChannelMessages.length, hasMoreChannelMessages, loadingOlderChannelMessages, loadingChannelMessages, activeChannelId, activeServer, onLoadOlderChannelMessages]);

    if (servers.length === 0) {
      return (
        <div className="empty-state">
          <h2>Добро пожаловать в Hearth</h2>
          <p>Создайте первое пространство для команды, проекта или сообщества.</p>
          <button className="primary" onClick={() => setShowCreateServer(true)}>
            <Plus size={16} />
            Создать пространство
          </button>
        </div>
      );
    }

    return (
      <div className={'workspace-grid servers ' + (showChannelSidebar ? '' : 'embedded-channel')}>
        <section className="channel-column">
          {activeServer ? (
            <ServerSidebar
              server={activeServer}
              activeChannelId={activeChannelId}
              onSelectChannel={setActiveChannelId}
              onOpenSettings={onOpenSettings}
            />
          ) : (
            <div className="muted">Выберите пространство из списка слева.</div>
          )}
        </section>
        <section className="chat-window">
          {!activeChannel && <p className="muted">Выберите канал, чтобы начать общение.</p>}
          {activeChannel && (
            <>
              <header className="chat-header">
                <div className="title">
                  <Hash size={14} />
                  {activeChannel.name}
                  <small>{activeChannel.topic}</small>
                </div>
                <div className="chat-actions">
                  <Button type="button" variant="ghost" size="sm" className="chat-action" onClick={() => { setMessageSearchOpen(true); setMessageSearchQuery(''); }} data-tooltip="Поиск по сообщениям (Ctrl+F)" aria-label="Поиск по сообщениям"><Search size={16} />Поиск</Button>
                  <Button type="button" variant="ghost" size="sm" className={pinnedPanelOpen ? 'active chat-action' : 'chat-action'} onClick={() => void togglePinnedPanel('channel')} data-tooltip="Закреплённые сообщения"><Pin size={16} />Закреплённые</Button>
                  <Button type="button" variant="ghost" size="sm" className={showMembersPanel ? 'active chat-action' : 'chat-action'} onClick={() => setShowMembersPanel((value) => !value)} data-tooltip="Показать участников" aria-label="Показать участников">
                    <Users size={16} />Участники
                  </Button>
                  {onEditChannel && <Button type="button" variant="ghost" size="sm" className="chat-action" onClick={onEditChannel} data-tooltip="Настройки канала" aria-label="Настройки канала"><Settings size={16} />Канал</Button>}
                </div>
              </header>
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
              {pinnedPanelOpen && <div className="pinned-messages-panel">
                <strong>Закреплённые сообщения</strong>
                {pinnedMessages.length ? pinnedMessages.map((pin) => <button className="pinned-message-item" key={pin.id} type="button" onClick={() => { setPinnedPanelOpen(false); void scrollToMessage(pin.id); }}>
                  <span>{pin.author.display_name || pin.author.username}{pin.author.is_banned && <small className="message-author-restricted">Заблокирован</small>}</span><small>{pin.content || 'Вложение'}</small>
                </button>) : <p>Пока ничего не закреплено.</p>}
              </div>}
              <div className="message-stream virtualized-message-stream" ref={messageStreamRef} onScroll={handleMessageStreamScroll}>
                {loadingChannelMessages && <p className="muted">Загружаем…</p>}
                {loadingOlderChannelMessages && <span className="message-history-loading" role="status">Загружаем предыдущие сообщения…</span>}
                {!loadingChannelMessages && <>
                  <div className="virtual-message-spacer" aria-hidden="true" style={{ height: virtualMessages.topPadding }} />
                  {activeChannelMessages.slice(virtualMessages.startIndex, virtualMessages.endIndex).map((message, visibleIndex) => {
                    const index = virtualMessages.startIndex + visibleIndex;
                    const previous = activeChannelMessages[index - 1];
                    const grouped = Boolean(previous && previous.author.id === message.author.id &&
                      new Date(message.created_at).getTime() - new Date(previous.created_at).getTime() < 5 * 60 * 1000);
                    const authorName = message.author.display_name || message.author.username;
                    const dayChanged = !previous || getMessageDayKey(previous.created_at) !== getMessageDayKey(message.created_at);
                    return (
                      <div key={message.id} className="virtual-message-item" data-virtual-key={message.id} ref={virtualMessages.getRowRef(message.id)}>
                        {dayChanged && <div className="message-day-divider"><span>{getMessageDayLabel(message.created_at)}</span></div>}
                        <article id={`hr-channel-message-${message.id}`} className={`message-row ${grouped ? 'grouped' : ''} ${animatedMessageIds.includes(`channel:${message.id}`) ? 'message-arrived' : ''}`}
                          onContextMenu={(event) => openMessageMenu(event, message, 'channel')}>
                          {grouped ? <span className="message-avatar-spacer" /> : <Avatar user={message.author} size={34} />}
                          <div className="message-body">
                            {!grouped && <header><strong>{authorName}</strong>{message.author.is_banned && <small className="message-author-restricted" role="status">Заблокирован</small>}<time data-tooltip={new Date(message.created_at).toLocaleString('ru-RU')}>{new Date(message.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></header>}
                            {message.reply_to && <MessageReplyPreview replyTo={message.reply_to} onClick={() => void scrollToMessage(message.reply_to!.id)} />}
                            {message.content && <MessageContent content={message.content} />}
                            {message.pin && <small className="message-pinned-label"><Pin size={11} />Закреплено</small>}
                            {message.author.id === user.id && message.read_receipt && message.read_receipt.read_count > 0 && <small className="message-read-receipt">Прочитано {message.read_receipt.read_count}/{message.read_receipt.member_count}</small>}
                            {message.attachment && <AttachmentPreview attachment={message.attachment} />}
                            <MessageReactions reactions={message.reactions || []} userId={user.id} onToggle={(emoji) => void toggleMessageReaction(message, 'channel', emoji)} />
                          </div>
                        </article>
                      </div>
                    );
                  })}
                  <div className="virtual-message-spacer" aria-hidden="true" style={{ height: virtualMessages.bottomPadding }} />
                </>}
              </div>
              {replyingTo?.kind === 'channel' && (
                <div className="composer-editing-banner composer-replying-banner">
                  <span>Ответ для {replyingTo.message.author.display_name || replyingTo.message.author.username}{replyingTo.message.author.is_banned && <small className="message-author-restricted">Заблокирован</small>}: {replyingTo.message.content || 'Вложение'}</span>
                  <button type="button" className="link" onClick={() => setReplyingTo(null)}>Отмена</button>
                </div>
              )}
              {editingChannelMessageId !== null && (
                <div className="composer-editing-banner">
                  <span>Редактирование сообщения</span>
                  <button type="button" className="link" onClick={() => { setEditingChannelMessageId(null); setChannelComposer(''); }}>Отмена</button>
                </div>
              )}

              <div className="composer">
                <label className="file-pill">
                  <Paperclip size={16} />
                  <Input
                    type="file"
                    hidden
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) setChannelUpload(file);
                    }}
                  />
                </label>
                <button type="button" className="composer-code-button" data-tooltip="Вставить блок кода" aria-label="Вставить блок кода" onClick={() => insertCodeBlock(true)}><Code size={16} /></button>
                <Textarea
                  ref={channelComposerRef}
                  placeholder={`Сообщение #${activeChannel.name}`}
                  value={channelComposer}
                  onChange={(event) => setChannelComposer(event.target.value)}
                  onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void handleSendChannelMessage(); } }}
                  onPaste={(event) => { const file = Array.from(event.clipboardData.files)[0]; if (file) { event.preventDefault(); setChannelUpload(file); } }}
                  rows={1}
                />
                <button className="primary tiny" onClick={handleSendChannelMessage}>
                  <SendHorizontal size={16} />
                </button>
              </div>
              {channelUpload && (
                <div className="upload-preview">
                  <ImageIcon size={16} />
                  <span>{channelUpload.name}</span>
                  <button className="link" onClick={() => setChannelUpload(null)}>
                    Удалить
                  </button>
                </div>
              )}
            </>
          )}
        </section>
        <ServerMemberManagement visible={showMembersPanel} server={activeServer} userId={user.id}
          onClose={() => setShowMembersPanel(false)} activeServerIdRef={activeServerIdRef} />
      </div>
    );
}
