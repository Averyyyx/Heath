import type { Message, ChannelMessage } from '../../types';
import { Copy, Link as LinkIcon, MessageCircle, Pencil, Pin, X } from 'lucide-react';
export type MessageContext = { x: number; y: number; message: Message | ChannelMessage; kind: 'dm' | 'channel' } | null;
type MessageContextMenuProps = {
  context: MessageContext; currentUserId: number; onClose: () => void;
  onToggleReaction: (message: Message | ChannelMessage, kind: 'dm' | 'channel', emoji: string) => Promise<void>;
  onTogglePin: (message: Message | ChannelMessage, kind: 'dm' | 'channel') => Promise<void>;
  onReply: (message: Message | ChannelMessage, kind: 'dm' | 'channel') => void;
  onEdit: (message: Message | ChannelMessage) => void;
  onDelete: (message: Message | ChannelMessage, kind: 'dm' | 'channel') => Promise<void>;
};
async function copyText(value: string): Promise<void> {
  try { await navigator.clipboard.writeText(value); }
  catch {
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
export function MessageContextMenu({
  context, currentUserId, onClose, onToggleReaction, onTogglePin, onReply, onEdit, onDelete
}: MessageContextMenuProps) {
  if (!context) return null;
  return (
    <div className="message-context-backdrop" onPointerDown={onClose}>
      <div className="hr-context-menu" style={{
        left: Math.min(context.x, window.innerWidth - 220),
        top: Math.min(context.y, window.innerHeight - 150)
      }} onPointerDown={(event) => event.stopPropagation()}>
        <div className="message-context-reactions" aria-label="Добавить реакцию">
          {['👍', '❤️', '😂', '😮', '😢', '🔥', '🎉', '👀'].map((emoji) => (
            <button className="reaction-picker-button" key={emoji} type="button" data-tooltip={`Добавить реакцию ${emoji}`} onClick={() => void onToggleReaction(context.message, context.kind, emoji)}>{emoji}</button>
          ))}
        </div>
        <button type="button" className="context-menu-action" onClick={() => void onTogglePin(context.message, context.kind)}>
          <Pin size={14} /><span>{context.message.pin ? 'Открепить' : 'Закрепить'}</span>
        </button>
        <button type="button" className="context-menu-action" onClick={() => onReply(context.message, context.kind)}>
          <MessageCircle size={14} /><span>Ответить</span>
        </button>
        <button type="button" className="context-menu-action" onClick={() => {
          void copyText(context.message.content || context.message.attachment?.name || '');
          onClose();
        }}><Copy size={14} /><span>Копировать текст</span></button>
        <button type="button" className="context-menu-action" onClick={() => {
          const message = context.message;
          const link = context.kind === 'dm' && 'conversation_id' in message
            ? `hearth://dm/${message.conversation_id}/message/${message.id}`
            : `hearth://channel/${(message as ChannelMessage).server_id}/${(message as ChannelMessage).channel_id}/message/${message.id}`;
          void copyText(link);
          onClose();
        }}><LinkIcon /><span>Копировать ссылку</span></button>
        {context.message.author.id === currentUserId && (
          <>
            {context.message.content && (
              <button type="button" className="context-menu-action" onClick={() => onEdit(context.message)}>
                <Pencil size={14} /><span>Редактировать</span>
              </button>
            )}
            <button type="button" className="danger" onClick={() => void onDelete(context.message, context.kind)}>
              <X size={14} /><span>Удалить сообщение</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
