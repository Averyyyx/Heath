import { apiFetch } from '../../lib/api';
import type { Message, ChannelMessage } from '../../types';
import type { MessengerMessageActionsOptions } from './useMessengerMessageActions';
import { showAlert } from '../dialogs/dialogs';
type Options = Pick<MessengerMessageActionsOptions,
  'activeConversationId' | 'activeServerId' | 'activeChannelId' | 'pinnedPanelOpen' |
  'setMessageStore' | 'setChannelMessages' | 'setPinnedMessages' | 'setPinnedPanelOpen' | 'setMessageContext'
>;
export function createMessagePinActions(options: Options) {
  const { activeConversationId, activeServerId, activeChannelId, pinnedPanelOpen,
    setMessageStore, setChannelMessages, setPinnedMessages, setPinnedPanelOpen, setMessageContext } = options;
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
      void showAlert((error as Error).message);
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
      void showAlert((error as Error).message);
    }
  }
  

  return { toggleMessagePin, togglePinnedPanel };
}
