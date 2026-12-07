import { apiFetch } from '../../lib/api';
import type { Message, ChannelMessage } from '../../types';
import type { MessengerMessageActionsOptions } from './useMessengerMessageActions';
import { askConfirm, showAlert } from '../dialogs/dialogs';
type Options = Pick<MessengerMessageActionsOptions,
  'user' | 'setMessageStore' | 'setChannelMessages' | 'setMessageContext'
>;
export function createMessageReactionActions(options: Options) {
  const { user, setMessageStore, setChannelMessages, setMessageContext } = options;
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
      void showAlert((error as Error).message);
    }
  }
  
  async function deleteMessage(message: Message | ChannelMessage, kind: 'dm' | 'channel') {
    if (message.author.id !== user.id) return;
    const confirmText = 'Удалить это сообщение?';
    if (!(await askConfirm(confirmText, { confirmLabel: 'Удалить', danger: true }))) return;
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
    } catch (error) { void showAlert((error as Error).message); }
  }
  

  return { toggleMessageReaction, deleteMessage };
}
