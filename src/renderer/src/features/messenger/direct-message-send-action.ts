import { apiFetch } from '../../lib/api';
import { playHearthSound } from '../../lib/sounds';
import { appendUniqueMessage } from './message-store';
import type { MessengerMessageActionsOptions } from './useMessengerMessageActions';
import { showAlert } from '../dialogs/dialogs';
type Options = Pick<MessengerMessageActionsOptions,
  'activeConversationId' | 'composerText' | 'editingMessageId' | 'replyingTo' | 'uploadFile' |
  'setMessageStore' | 'setComposerText' | 'setEditingMessageId' | 'setAnimatedMessageIds' |
  'setUploadFile' | 'setReplyingTo'
> & { sendTyping: (isTyping: boolean) => void };
export function createDirectMessageSendAction(options: Options) {
  const { activeConversationId, composerText, editingMessageId, replyingTo, uploadFile,
    setMessageStore, setComposerText, setEditingMessageId, setAnimatedMessageIds,
    setUploadFile, setReplyingTo, sendTyping } = options;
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
      void showAlert((error as Error).message);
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


  return { handleSendMessage };
}
