import { useState } from 'react';
import type { ReactNode } from 'react';
import { Hash, Plus, Settings, Volume2, Copy, ChevronDown, ChevronRight, Lock, BadgeCheck, Handshake } from 'lucide-react';
import type { ChannelMessage, Message, MessageReaction, MessageReply, Server } from '../../types';
import { Avatar } from '../Avatar';
import { hasServerPermission, SERVER_PERMISSION } from '../../lib/server-permissions';
import { ServerBadge } from '../../features/server-badges/ServerBadge';

export function ServerSidebar({
  server,
  activeChannelId,
  onSelectChannel,
  onOpenSettings,
  onCreateChannel
}: {
  server: Server;
  activeChannelId: number | null;
  onSelectChannel: (channelId: number) => void;
  onOpenSettings?: () => void;
  onCreateChannel?: () => void;
}) {
  const [collapsedCategoriesByServer, setCollapsedCategoriesByServer] = useState<Record<number, number[]>>({});
  const collapsedCategories = collapsedCategoriesByServer[server.id] || [];
  const canManageServer = hasServerPermission(server.current_permissions || 0, SERVER_PERMISSION.MANAGE_SERVER);
  const canManageRoles = hasServerPermission(server.current_permissions || 0, SERVER_PERMISSION.MANAGE_ROLES);
  const canManageChannels = hasServerPermission(server.current_permissions || 0, SERVER_PERMISSION.MANAGE_CHANNELS);
  const textChannels = server.channels.filter((channel) => channel.type === 'text' && !channel.category_id && (canManageChannels || channel.canView !== false));
  const voiceChannels = server.channels.filter((channel) => channel.type === 'voice' && !channel.category_id && (canManageChannels || channel.canView !== false));

  const renderChannel = (channel: Server['channels'][number]) => {
    const canView = channel.canView !== false;
    return channel.type === 'text'
      ? <button key={channel.id} type="button" disabled={!canView}
          className={`channel ${activeChannelId === channel.id ? 'active' : ''} ${!canView ? 'locked' : ''}`}
          data-tooltip={canView ? undefined : 'Нет права просматривать этот канал'}
          onClick={() => { if (canView) onSelectChannel(channel.id); }}>
          {canView ? <Hash size={14} /> : <Lock size={14} />}{channel.name}
        </button>
      : <div key={channel.id} className="channel voice channel-unavailable" data-tooltip={canView ? 'Подключайтесь к голосовому каналу через дерево пространства' : 'Нет права просматривать этот канал'}>
          {canView ? <Volume2 size={14} /> : <Lock size={14} />}{channel.name}
        </div>;
  };

  const renderGroup = (title: string, channels: Server['channels']) => (
    <div className="channel-group" key={title}>
      <div className="group-title-row"><p className="group-title">{title}</p>{canManageChannels && onCreateChannel && <button type="button" className="ghost-icon" data-tooltip="Создать канал" onClick={onCreateChannel}><Plus size={14} /></button>}</div>
      {channels.map(renderChannel)}
      {channels.length === 0 && <p className="muted">Пока нет каналов.</p>}
    </div>
  );

  return (
    <>
      <div className="channel-header">
        {server.name}<ServerBadge badge={server.badge} />
        {(canManageServer || canManageRoles) && onOpenSettings && <button type="button" className="ghost-icon" data-tooltip="Настройки пространства" onClick={onOpenSettings}>
          <Settings size={16} />
        </button>}
      </div>
      {renderGroup('текстовые', textChannels)}
      {renderGroup('голосовые', voiceChannels)}
      {server.channels.filter((channel) => channel.type === 'category').map((category) => {
        const children = server.channels.filter((channel) => channel.category_id === category.id && (canManageChannels || channel.canView !== false));
        if (!canManageChannels && children.length === 0) return null;
        const collapsed = collapsedCategories.includes(category.id);
        return <div className="channel-group" key={category.id}>
          <div className="group-title-row">
            <button type="button" className="sidebar-channel-category-toggle" onClick={() => setCollapsedCategoriesByServer((current) => {
                const collapsed = current[server.id] || [];
                return { ...current, [server.id]: collapsed.includes(category.id) ? collapsed.filter((id) => id !== category.id) : [...collapsed, category.id] };
              })}>
              {collapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
              <strong>{category.name}</strong>
            </button>
          </div>
          {!collapsed && children.map(renderChannel)}
        </div>;
      })}
      <footer className="self-card">
        <div>
          <p>{server.role === 'owner' ? 'Вы — владелец' : 'Участник'}</p>
          <small>{server.description || 'Настройте пространство в любой момент'}</small>
        </div>
        <span className="self-status"><span className="status-dot" />В сети</span>
      </footer>
    </>
  );
}

export function getMessageDayKey(value: string) {
  const date = new Date(value);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

export function getMessageDayLabel(value: string) {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const dayStamp = (item: Date) => new Date(item.getFullYear(), item.getMonth(), item.getDate()).getTime();
  if (dayStamp(date) === dayStamp(today)) return 'Сегодня';
  if (dayStamp(date) === dayStamp(yesterday)) return 'Вчера';
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

export function copyText(value: string) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(value);
  const area = document.createElement('textarea');
  area.value = value;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  document.execCommand('copy');
  area.remove();
  return Promise.resolve();
}

export function InlineContent({ text }: { text: string }) {
  const expression = /`([^`]+)`|(https?:\/\/[^\s<>]+)/g;
  const parts: ReactNode[] = [];
  let last = 0, match: RegExpExecArray | null, key = 0;
  while ((match = expression.exec(text))) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    if (match[1] !== undefined) {
      parts.push(<code key={key++} className="inline-code">{match[1]}</code>);
    } else if (match[2]) {
      const href = match[2].replace(/[),.!?]+$/, '');
      const suffix = match[2].slice(href.length);
      parts.push(<a key={key++} href={href} target="_blank" rel="noreferrer">{href}</a>, suffix);
    }
    last = expression.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

export function MessageReactions({ reactions, userId, onToggle }: {
  reactions: MessageReaction[];
  userId: number;
  onToggle: (emoji: string) => void;
}) {
  if (!reactions.length) return null;
  return (
    <div className="message-reactions" aria-label="Реакции на сообщение">
      {reactions.map((reaction) => (
        <button key={reaction.emoji} type="button"
          className={reaction.user_ids.includes(userId) ? 'message-reaction active' : 'message-reaction'} data-tooltip={reaction.user_ids.includes(userId) ? 'Убрать реакцию' : 'Добавить реакцию'}
          onClick={() => onToggle(reaction.emoji)}>
          <span>{reaction.emoji}</span><small>{reaction.count}</small>
        </button>
      ))}
    </div>
  );
}

export function MessageReplyPreview({ replyTo, onClick }: { replyTo: MessageReply; onClick: () => void }) {
  return (
    <button type="button" className="message-reply-preview" onClick={onClick} data-tooltip="Перейти к исходному сообщению">
      <span className="message-reply-author">{replyTo.author.display_name || replyTo.author.username}{replyTo.author.is_banned && <small className="message-author-restricted">Заблокирован</small>}{replyTo.author.badges?.includes('dev') && <BadgeCheck size={13} aria-label="Разработчик Hearth" />}{replyTo.author.badges?.includes('confirmed') && <BadgeCheck size={13} aria-label="Подтверждённый аккаунт" />}{replyTo.author.badges?.includes('partner') && <Handshake size={13} aria-label="Партнёр Hearth" />}</span>
      <span className="message-reply-content">{replyTo.content || 'Сообщение без текста'}</span>
    </button>
  );
}

export function MessageContent({ content }: { content: string }) {
  const blocks = content.split(/```([a-zA-Z0-9_+.-]*)\n?([\s\S]*?)```/g);
  if (blocks.length === 1) {
    return <div className="message-content"><p><InlineContent text={content} /></p></div>;
  }
  const result: ReactNode[] = [];
  for (let index = 0; index < blocks.length; index += 3) {
    if (blocks[index]) result.push(<p key={`text-${index}`}><InlineContent text={blocks[index]} /></p>);
    const language = blocks[index + 1];
    const code = blocks[index + 2];
    if (code !== undefined) {
      result.push(<div className="message-code-block" key={`code-${index}`}>
        <header><span>{language || 'CODE'}</span><button type="button" className="code-copy-button" data-tooltip="Копировать код" aria-label="Копировать код"
          onClick={() => void copyText(code.trimEnd())}><Copy size={13} />Копировать</button></header>
        <pre><code>{code.replace(/\n$/, '')}</code></pre>
      </div>);
    }
  }
  return <div className="message-content">{result}</div>;
}

export function AttachmentPreview({ attachment }: { attachment: Message['attachment'] | ChannelMessage['attachment'] }) {
  if (!attachment) return null;
  const isImage = attachment.mime.startsWith('image/');
  return (
    <div className="attachment-preview">
      {isImage ? (
        <img src={attachment.url} alt={attachment.name} />
      ) : (
        <a href={attachment.url} target="_blank" rel="noreferrer">
          {attachment.name}
        </a>
      )}
    </div>
  );
}

