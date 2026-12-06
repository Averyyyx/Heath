import type { Dispatch, MutableRefObject, SetStateAction, MouseEvent as ReactMouseEvent } from 'react';
import type { Socket } from 'socket.io-client';
import { apiFetch } from '../../lib/api';
import { playHearthSound } from '../../lib/sounds';
import type { Channel, ChannelMessage, Message, Server, User } from '../../types';
import { appendUniqueMessage, appendUniqueChannelMessage, type MessageStore, type ChannelMessageStore } from './useMessengerSocketEvents';

type Setter<T> = Dispatch<SetStateAction<T>>;
type ReplyTarget = { message: Message | ChannelMessage; kind: 'dm' | 'channel' } | null;
type MessageContext = { x: number; y: number; message: Message | ChannelMessage; kind: 'dm' | 'channel' } | null;
type ServerModalStatus = { type: 'idle' | 'loading' | 'success' | 'error'; message?: string };

type MessengerMessageActionsOptions = {
  user: User; activeConversationId: number | null; activeServerId: number | null;
  activeChannelId: number | null; activeChannel: Channel | null; pinnedPanelOpen: boolean;
  composerText: string; editingMessageId: number | null; editingChannelMessageId: number | null;
  replyingTo: ReplyTarget; uploadFile: File | null; channelComposer: string; channelUpload: File | null;
  socketRef: MutableRefObject<Socket | null>; typingTimerRef: MutableRefObject<number | null>;
  lastTypingSentRef: MutableRefObject<number>; composerRef: MutableRefObject<HTMLTextAreaElement | null>;
  channelComposerRef: MutableRefObject<HTMLTextAreaElement | null>;
  setMessageStore: Setter<MessageStore>; setChannelMessages: Setter<ChannelMessageStore>;
  setPinnedMessages: Setter<Array<Message | ChannelMessage>>; setPinnedPanelOpen: Setter<boolean>;
  setMessageContext: Setter<MessageContext>; setReplyingTo: Setter<ReplyTarget>;
  setEditingMessageId: Setter<number | null>; setEditingChannelMessageId: Setter<number | null>;
  setChannelUpload: Setter<File | null>; setChannelComposer: Setter<string>;
  setUploadFile: Setter<File | null>; setComposerText: Setter<string>;
  setAnimatedMessageIds: Setter<string[]>; setServerModalStatus: Setter<ServerModalStatus>;
  setShowCreateServer: Setter<boolean>; setServers: Setter<Server[]>;
  setActiveServerId: Setter<number | null>;
};

export function useMessengerMessageActions({
  user, activeConversationId, activeServerId, activeChannelId, activeChannel, pinnedPanelOpen,
  composerText, editingMessageId, editingChannelMessageId, replyingTo, uploadFile,
  channelComposer, channelUpload, socketRef, typingTimerRef, lastTypingSentRef,
  composerRef, channelComposerRef, setMessageStore, setChannelMessages, setPinnedMessages,
  setPinnedPanelOpen, setMessageContext, setReplyingTo, setEditingMessageId,
  setEditingChannelMessageId, setChannelUpload, setChannelComposer, setUploadFile,
  setComposerText, setAnimatedMessageIds, setServerModalStatus, setShowCreateServer,
  setServers, setActiveServerId
}: MessengerMessageActionsOptions) {
    async function toggleMessagePin(message: Message | ChannelMessage, kind: 'dm' | 'channel') {
      const action = message.pin ? 'unpin' : 'pin';
      try {
        const path = kind === 'dm' && 'conversation_id' in message
          ? `/api/conversations/${message.conversation_id}/messages/${message.id}/pin`
          : `/api/servers/${(message as ChannelMessage).server_id}/channels/${(message as ChannelMessage).channel_id}/messages/${message.id}/pin`;
        const response = await apiFetch(path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action })
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || 'Не удалось изменить закрепление.');
        if (kind === 'dm' && 'conversation_id' in message) {
          setMessageStore((prev) => ({ ...prev, [message.conversation_id]: (prev[message.conversation_id] || []).map((item) => item.id === message.id ? { ...item, pin: payload.pin } : item) }));
        } else {
          const channelId = (message as ChannelMessage).channel_id;
          setChannelMessages((prev) => ({ ...prev, [channelId]: (prev[channelId] || []).map((item) => item.id === message.id ? { ...item, pin: payload.pin } : item) }));
        }
        setPinnedMessages((prev) => action === 'pin'
          ? [...prev.filter((item) => item.id !== message.id), { ...message, pin: payload.pin }]
          : prev.filter((item) => item.id !== message.id));
        setMessageContext(null);
      } catch (error) {
        window.alert((error as Error).message);
      }
    }
  
    async function togglePinnedPanel(kind: 'dm' | 'channel') {
      if (pinnedPanelOpen) { setPinnedPanelOpen(false); return; }
      try {
        const path = kind === 'dm' && activeConversationId
          ? `/api/conversations/${activeConversationId}/pins`
          : activeServerId && activeChannelId
            ? `/api/servers/${activeServerId}/channels/${activeChannelId}/pins`
            : '';
        if (!path) return;
        const response = await apiFetch(path);
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || 'Не удалось загрузить закреплённые сообщения.');
        setPinnedMessages(payload.pins || []);
        setPinnedPanelOpen(true);
      } catch (error) {
        window.alert((error as Error).message);
      }
    }
  
    async function toggleMessageReaction(message: Message | ChannelMessage, kind: 'dm' | 'channel', emoji: string) {
      try {
        const path = kind === 'dm' && 'conversation_id' in message
          ? `/api/conversations/${message.conversation_id}/messages/${message.id}/reactions`
          : `/api/servers/${(message as ChannelMessage).server_id}/channels/${(message as ChannelMessage).channel_id}/messages/${message.id}/reactions`;
        const response = await apiFetch(path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ emoji })
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || 'Не удалось добавить реакцию.');
        if (kind === 'dm' && 'conversation_id' in message) {
          setMessageStore((prev) => ({
            ...prev,
            [message.conversation_id]: (prev[message.conversation_id] || []).map((item) => item.id === message.id ? { ...item, reactions: payload.reactions || [] } : item)
          }));
        } else {
          const channelId = (message as ChannelMessage).channel_id;
          setChannelMessages((prev) => ({
            ...prev,
            [channelId]: (prev[channelId] || []).map((item) => item.id === message.id ? { ...item, reactions: payload.reactions || [] } : item)
          }));
        }
        setMessageContext(null);
      } catch (error) {
        window.alert((error as Error).message);
      }
    }
  
    async function deleteMessage(message: Message | ChannelMessage, kind: 'dm' | 'channel') {
      if (message.author.id !== user.id) return;
      const confirmText = 'Удалить это сообщение?';
      if (!window.confirm(confirmText)) return;
      try {
        const path = kind === 'dm' && 'conversation_id' in message
          ? `/api/conversations/${message.conversation_id}/messages/${message.id}`
          : `/api/servers/${(message as ChannelMessage).server_id}/channels/${(message as ChannelMessage).channel_id}/messages/${message.id}`;
        const response = await apiFetch(path, { method: 'DELETE' });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || 'Не удалось удалить сообщение.');
        setMessageContext(null);
        if (kind === 'dm' && 'conversation_id' in message) {
          setMessageStore((prev) => ({ ...prev, [message.conversation_id]: (prev[message.conversation_id] || []).filter((item) => item.id !== message.id) }));
        } else {
          const channelId = (message as ChannelMessage).channel_id;
          setChannelMessages((prev) => ({ ...prev, [channelId]: (prev[channelId] || []).filter((item) => item.id !== message.id) }));
        }
      } catch (error) { window.alert((error as Error).message); }
    }
  
    function jumpToSearchResult(messageId: number) {
      const prefix = activeChannel ? 'hr-channel-message-' : 'hr-message-';
      setMessageSearchOpen(false);
      window.requestAnimationFrame(() => {
        document.getElementById(prefix + messageId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
  
    function beginReplyMessage(message: Message | ChannelMessage, kind: 'dm' | 'channel') {
      setReplyingTo({ message, kind });
      setMessageContext(null);
      if (kind === 'dm') {
        setEditingMessageId(null);
        window.requestAnimationFrame(() => composerRef.current?.focus());
      } else {
        setEditingChannelMessageId(null);
        window.requestAnimationFrame(() => channelComposerRef.current?.focus());
      }
    }
  
    function beginEditMessage(message: Message | ChannelMessage) {
      if (message.author.id !== user.id || !message.content) return;
      setMessageContext(null);
      setReplyingTo(null);
      if ('channel_id' in message) {
        setEditingMessageId(null);
        setEditingChannelMessageId(message.id);
        setChannelUpload(null);
        setChannelComposer(message.content);
        window.requestAnimationFrame(() => channelComposerRef.current?.focus());
        return;
      }
      setEditingChannelMessageId(null);
      setUploadFile(null);
      setEditingMessageId(message.id);
      setComposerText(message.content);
      window.requestAnimationFrame(() => composerRef.current?.focus());
    }
  
    function openMessageMenu(event: ReactMouseEvent, message: Message | ChannelMessage, kind: 'dm' | 'channel') {
      event.preventDefault();
      setMessageContext({ x: event.clientX, y: event.clientY, message, kind });
    }
  
    function sendTyping(isTyping: boolean) {
      if (!activeConversationId || !socketRef.current) return;
      if (isTyping) {
        const now = Date.now();
        if (now - lastTypingSentRef.current >= 1000) {
          socketRef.current.emit('typing', { conversationId: activeConversationId, isTyping: true });
          lastTypingSentRef.current = now;
        }
        if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
        typingTimerRef.current = window.setTimeout(() => {
          socketRef.current?.emit('typing', { conversationId: activeConversationId, isTyping: false });
          typingTimerRef.current = null;
        }, 2200);
      } else {
        if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
        socketRef.current.emit('typing', { conversationId: activeConversationId, isTyping: false });
      }
    }
  
    async function handleSendMessage() {
      sendTyping(false);
      if (!activeConversationId) return;
      if (!composerText.trim() && !uploadFile) return;
  
      if (editingMessageId !== null) {
        try {
          const response = await apiFetch(`/api/conversations/${activeConversationId}/messages/${editingMessageId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content: composerText })
          });
          const payload = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(payload.message || 'Не удалось изменить сообщение.');
          setMessageStore((prev) => ({
            ...prev,
            [activeConversationId]: (prev[activeConversationId] || []).map((item) => item.id === editingMessageId ? payload.message : item)
          }));
          setComposerText('');
          setEditingMessageId(null);
        } catch (error) {
          window.alert((error as Error).message);
        }
        return;
      }
  
      const formData = new FormData();
      formData.append('content', composerText);
      if (replyingTo?.kind === 'dm') formData.append('replyToMessageId', String(replyingTo.message.id));
      if (uploadFile) {
        formData.append('attachment', uploadFile);
      }
  
      try {
        const response = await apiFetch(`/api/conversations/${activeConversationId}/messages`, {
          method: 'POST',
          body: formData
        });
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          throw new Error(payload.message || 'Failed to send message');
        }
        const data = await response.json();
        setMessageStore((prev) => appendUniqueMessage(prev, activeConversationId, data.message));
        const sentKey = `dm:${data.message.id}`;
        setAnimatedMessageIds((current) => [...current.filter((item) => item !== sentKey), sentKey]);
        window.setTimeout(() => setAnimatedMessageIds((current) => current.filter((item) => item !== sentKey)), 850);
        playHearthSound('send');
        setComposerText('');
        setUploadFile(null);
        setReplyingTo(null);
      } catch (error) {
        playHearthSound('error');
        console.error(error);
      }
    }
  
    async function handleSendChannelMessage() {
      if (!activeServerId || !activeChannelId) return;
      if (!channelComposer.trim() && !channelUpload) return;
  
      if (editingChannelMessageId !== null) {
        try {
          const response = await apiFetch(`/api/servers/${activeServerId}/channels/${activeChannelId}/messages/${editingChannelMessageId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content: channelComposer })
          });
          const payload = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(payload.message || 'Не удалось изменить сообщение.');
          setChannelMessages((prev) => ({
            ...prev,
            [activeChannelId]: (prev[activeChannelId] || []).map((item) => item.id === editingChannelMessageId ? payload.message : item)
          }));
          setChannelComposer('');
          setEditingChannelMessageId(null);
        } catch (error) {
          window.alert((error as Error).message);
        }
        return;
      }
  
      const formData = new FormData();
      formData.append('content', channelComposer);
      if (replyingTo?.kind === 'channel') formData.append('replyToMessageId', String(replyingTo.message.id));
      if (channelUpload) {
        formData.append('attachment', channelUpload);
      }
  
      try {
        const response = await apiFetch(
          `/api/servers/${activeServerId}/channels/${activeChannelId}/messages`,
          {
            method: 'POST',
            body: formData
          }
        );
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          throw new Error(payload.message || 'Failed to send message');
        }
        const data = await response.json();
        setChannelMessages((prev) => appendUniqueChannelMessage(prev, activeChannelId, data.message));
        const sentKey = `channel:${data.message.id}`;
        setAnimatedMessageIds((current) => [...current.filter((item) => item !== sentKey), sentKey]);
        window.setTimeout(() => setAnimatedMessageIds((current) => current.filter((item) => item !== sentKey)), 850);
        playHearthSound('send');
        setChannelComposer('');
        setChannelUpload(null);
        setReplyingTo(null);
      } catch (error) {
        playHearthSound('error');
        console.error(error);
      }
    }
  
    async function handleCreateServer(payload: { name: string; description: string }) {
      setServerModalStatus({ type: 'loading', message: 'Создаём пространство…' });
      try {
        const response = await apiFetch('/api/servers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(body.message || 'Не удалось создать пространство');
        }
        const data = await response.json();
        setServerModalStatus({ type: 'success', message: 'Сервер готов' });
        setShowCreateServer(false);
        setServers((prev) => {
          const next = [...prev, data.server as Server];
          return next.sort(
            (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );
        });
        setActiveServerId(data.server.id);
      } catch (error) {
        setServerModalStatus({ type: 'error', message: (error as Error).message });
      }
    }
  return {
    toggleMessagePin,
    togglePinnedPanel,
    toggleMessageReaction,
    deleteMessage,
    jumpToSearchResult,
    beginReplyMessage,
    beginEditMessage,
    openMessageMenu,
    sendTyping,
    handleSendMessage,
    handleSendChannelMessage,
    handleCreateServer
  };
}
