import { apiFetch } from '../../lib/api';
import { playHearthSound } from '../../lib/sounds';
import { appendUniqueChannelMessage } from './message-store';
import type { MessengerMessageActionsOptions } from './useMessengerMessageActions';
import { showAlert } from '../dialogs/dialogs';
type Options = Pick<MessengerMessageActionsOptions,
  'activeServerId' | 'activeChannelId' | 'channelComposer' | 'channelUpload' |
  'editingChannelMessageId' | 'replyingTo' | 'setChannelMessages' | 'setChannelComposer' |
  'setEditingChannelMessageId' | 'setAnimatedMessageIds' | 'setChannelUpload' | 'setReplyingTo'
>;
export function createChannelMessageSendAction(options: Options) {
  const { activeServerId, activeChannelId, channelComposer, channelUpload,
    editingChannelMessageId, replyingTo, setChannelMessages, setChannelComposer,
    setEditingChannelMessageId, setAnimatedMessageIds, setChannelUpload, setReplyingTo } = options;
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
      void showAlert((error as Error).message);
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


  return { handleSendChannelMessage };
}
