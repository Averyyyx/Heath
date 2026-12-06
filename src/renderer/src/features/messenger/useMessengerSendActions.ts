import { apiFetch } from '../../lib/api';
import { playHearthSound } from '../../lib/sounds';
import type { Server } from '../../types';
import { appendUniqueMessage, appendUniqueChannelMessage } from './useMessengerSocketEvents';
import type { MessengerMessageActionsOptions } from './useMessengerMessageActions';

type SendOptions = Pick<MessengerMessageActionsOptions,
  | 'activeConversationId' | 'activeServerId' | 'activeChannelId' | 'composerText'
  | 'editingMessageId' | 'editingChannelMessageId' | 'replyingTo' | 'uploadFile'
  | 'channelComposer' | 'channelUpload' | 'socketRef' | 'typingTimerRef'
  | 'lastTypingSentRef' | 'setMessageStore' | 'setChannelMessages'
  | 'setAnimatedMessageIds' | 'setComposerText' | 'setEditingMessageId'
  | 'setEditingChannelMessageId' | 'setUploadFile' | 'setChannelComposer'
  | 'setChannelUpload' | 'setReplyingTo' | 'setServerModalStatus'
  | 'setShowCreateServer' | 'setServers' | 'setActiveServerId'
>;

export function useMessengerSendActions(options: SendOptions) {
  const {
    activeConversationId, activeServerId, activeChannelId, composerText,
    editingMessageId, editingChannelMessageId, replyingTo, uploadFile,
    channelComposer, channelUpload, socketRef, typingTimerRef, lastTypingSentRef,
    setMessageStore, setChannelMessages, setAnimatedMessageIds, setComposerText,
    setEditingMessageId, setEditingChannelMessageId, setUploadFile, setChannelComposer,
    setChannelUpload, setReplyingTo, setServerModalStatus, setShowCreateServer,
    setServers, setActiveServerId
  } = options;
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

  return { sendTyping, handleSendMessage, handleSendChannelMessage, handleCreateServer };
}
