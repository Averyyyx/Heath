import { useEffect, useMemo, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { FolderPlus, Plus, Search, Settings, Users } from 'lucide-react';
import { Avatar } from '../../components/Avatar';
import { ProfileHoverCard, ServerHoverCard } from '../../components/HoverCards';
import { DefaultAvatar } from '../../components/DefaultAvatar';
import { Input } from '../../components/ui';
import { ServerChannelTree } from '../server-channels/ServerChannelTree';
import { hasServerPermission, SERVER_PERMISSION } from '../../lib/server-permissions';
import type { Conversation, FriendPayload, FriendRecord, Server } from '../../types';
import type { SidebarPin } from '../../components/AppChrome';
import './WorkspaceNavigation.css';
import { ServerBadge } from '../server-badges/ServerBadge';

type VoiceMember = {
  user: { id: number; username: string; display_name: string; avatar_url: string; avatar_color?: string };
  muted: boolean;
  deafened: boolean;
};

type Props = {
  servers: Server[];
  friends: FriendPayload;
  conversations: Conversation[];
  userId: number;
  currentServerId?: number;
  activeTabId: string;
  activeTabKind: string;
  unreadRequests: number;
  unreadChannelCounts: Record<number, number>;
  unreadChannelMentionCounts: Record<number, number>;
  voiceParticipantsByChannel: Record<number, VoiceMember[]>;
  voiceSpeakingByChannel: Record<number, number[]>;
  onOpenHome: () => void;
  onOpenFriends: () => void;
  onCreateServer: () => void;
  onSelectServer: (server: Server) => void;
  onOpenFriend: (username: string) => void;
  onOpenConversation: (conversation: Conversation) => void;
  onServerContextMenu: (event: MouseEvent<HTMLButtonElement>, server: Server) => void;
  onFriendContextMenu: (event: MouseEvent<HTMLButtonElement>, friend: FriendRecord) => void;
  onCreateChannel: (server: Server, categoryId?: number) => void;
  onCreateCategory: (server: Server) => void;
  onOpenServerSettings: (server: Server) => void;
  onOpenChannelSettings: (target: SidebarPin) => void;
  onSelectTextChannel: (server: Server, channelId: number, background: boolean) => void;
  onOpenVoiceChannel: (server: Server, channelId: number) => void;
  onChannelContextMenu: (event: MouseEvent, target: SidebarPin) => void;
  children?: ReactNode;
};

function friendStatus(record: FriendRecord) {
  const user = record.user;
  if (user.custom_status) return user.custom_status;
  if (user.status === 'online') return 'В сети';
  if (user.status === 'idle') return 'Неактивен';
  if (user.status === 'dnd') return 'Не беспокоить';
  return 'Не в сети';
}

export function WorkspaceNavigation({
  servers, friends, conversations, userId, currentServerId, activeTabId, activeTabKind, unreadRequests,
  unreadChannelCounts, unreadChannelMentionCounts, voiceParticipantsByChannel, voiceSpeakingByChannel,
  onOpenHome, onOpenFriends, onCreateServer, onSelectServer, onOpenFriend, onOpenConversation,
  onServerContextMenu, onFriendContextMenu, onCreateChannel, onCreateCategory,
  onOpenServerSettings, onOpenChannelSettings, onSelectTextChannel, onOpenVoiceChannel,
  onChannelContextMenu, children
}: Props) {
  const [selectedServerId, setSelectedServerId] = useState<number | null>(currentServerId ?? null);
  const [friendQuery, setFriendQuery] = useState('');

  useEffect(() => {
    if (currentServerId) setSelectedServerId(currentServerId);
    else if (activeTabKind === 'home' || activeTabKind === 'friends' || activeTabKind === 'dm') setSelectedServerId(null);
  }, [currentServerId, activeTabKind]);

  const selectedServer = servers.find((server) => server.id === selectedServerId) || null;
  const filteredFriends = useMemo(() => {
    const query = friendQuery.trim().toLocaleLowerCase('ru-RU');
    if (!query) return friends.friends;
    return friends.friends.filter(({ user }) =>
      (user.display_name || user.username).toLocaleLowerCase('ru-RU').includes(query)
      || user.username.toLocaleLowerCase('ru-RU').includes(query)
    );
  }, [friends.friends, friendQuery]);

  function selectServer(server: Server) {
    setSelectedServerId(server.id);
    onSelectServer(server);
  }

  return (
    <div className="hr-workspace-navigation">
      <nav className="hr-server-rail" aria-label="Навигация Hearth">
        <button type="button" className={activeTabKind === 'home' ? 'hr-server-rail-button active home' : 'hr-server-rail-button home'}
          aria-label="Главная" aria-pressed={activeTabKind === 'home'} onClick={() => { setSelectedServerId(null); onOpenHome(); }}>
          <img src="/hr-mark.svg" alt="" />
        </button>
        <span className="hr-server-rail-divider" />
        <button type="button" className={activeTabKind === 'friends' || activeTabKind === 'dm' ? 'hr-server-rail-button active' : 'hr-server-rail-button'}
          aria-label="Друзья" aria-pressed={activeTabKind === 'friends' || activeTabKind === 'dm'} onClick={() => {
            setSelectedServerId(null);
            onOpenFriends();
          }}>
          <Users size={19} />
          {unreadRequests > 0 && <span className="hr-server-rail-badge">{unreadRequests > 99 ? '99+' : unreadRequests}</span>}
        </button>
        <span className="hr-server-rail-divider" />
        <div className="hr-server-rail-list">
          {servers.map((server) => {
            const active = selectedServerId === server.id;
            const imageUrl = server.icon.startsWith('http') || server.icon.startsWith('data:image/');
            return <ServerHoverCard key={server.id} server={server}>
              <button type="button"
                className={active ? 'hr-server-rail-button active server' : 'hr-server-rail-button server'}
                aria-label={server.name} aria-pressed={active}
                onClick={() => selectServer(server)}
                onContextMenu={(event) => { event.preventDefault(); onServerContextMenu(event, server); }}>
                {imageUrl ? <img src={server.icon} alt="" /> : server.icon
                  ? <span className="hr-server-rail-emoji">{server.icon}</span>
                  : <DefaultAvatar preset={(server.id * 7 + 3) % 12} size={34} />}
              </button>
            </ServerHoverCard>;
          })}
        </div>
        <button type="button" className="hr-server-rail-button add" aria-label="Создать пространство" data-tooltip="Создать пространство" onClick={onCreateServer}>
          <Plus size={19} />
        </button>
      </nav>

      <div className="hr-navigation-column">
        <div className="hr-navigation-content">
          {selectedServer ? (
            <section className="hr-navigation-server">
              <header className="hr-navigation-heading">
                <div><strong>{selectedServer.name}<ServerBadge badge={selectedServer.badge} /></strong><small>Пространство</small></div>
                <div className="hr-navigation-heading-actions">
                  {hasServerPermission(selectedServer.current_permissions || 0, SERVER_PERMISSION.MANAGE_CHANNELS) && <>
                    <button type="button" className="ghost-icon" aria-label="Создать канал" data-tooltip="Создать канал" onClick={() => onCreateChannel(selectedServer)}><Plus size={15} /></button>
                    <button type="button" className="ghost-icon" aria-label="Создать категорию" data-tooltip="Создать категорию" onClick={() => onCreateCategory(selectedServer)}><FolderPlus size={15} /></button>
                  </>}
                  {(hasServerPermission(selectedServer.current_permissions || 0, SERVER_PERMISSION.MANAGE_SERVER)
                    || hasServerPermission(selectedServer.current_permissions || 0, SERVER_PERMISSION.MANAGE_ROLES)) && (
                    <button type="button" className="ghost-icon" aria-label="Настройки пространства" data-tooltip="Настройки пространства" onClick={() => onOpenServerSettings(selectedServer)}><Settings size={15} /></button>
                  )}
                </div>
              </header>
              <div className="hr-navigation-channel-list">
                <ServerChannelTree server={selectedServer} expanded activeTabId={activeTabId}
                  unreadChannelCounts={unreadChannelCounts} unreadChannelMentionCounts={unreadChannelMentionCounts}
                  voiceParticipantsByChannel={voiceParticipantsByChannel} voiceSpeakingByChannel={voiceSpeakingByChannel}
                  onCreateChannel={onCreateChannel} onOpenChannelSettings={onOpenChannelSettings}
                  onSelectTextChannel={onSelectTextChannel} onOpenVoiceChannel={onOpenVoiceChannel}
                  onChannelContextMenu={onChannelContextMenu} />
                {selectedServer.channels.length === 0 && <p className="hr-navigation-empty">В этом пространстве пока нет каналов.</p>}
              </div>
            </section>
          ) : (
            <section className="hr-navigation-friends">
              <header className="hr-navigation-heading">
                <div><strong>Друзья</strong><small>{friends.friends.length} контактов</small></div>
                <button type="button" className="ghost-icon" aria-label="Найти друзей" data-tooltip="Найти друзей" onClick={onOpenFriends}><Search size={15} /></button>
              </header>
              <label className="hr-navigation-search">
                <Search size={14} />
                <Input value={friendQuery} onChange={(event) => setFriendQuery(event.target.value)} placeholder="Поиск друзей" aria-label="Поиск друзей" />
              </label>
              <div className="hr-navigation-social-scroll">
                <div className="hr-navigation-friend-list">
                  {filteredFriends.map((record) => (
                    <ProfileHoverCard key={record.id} user={record.user}>
                      <button type="button" className="hr-navigation-friend"
                        onClick={() => onOpenFriend(record.user.username)}
                        onContextMenu={(event) => { event.preventDefault(); onFriendContextMenu(event, record); }}>
                        <Avatar user={record.user} size={34} showStatus />
                        <span><strong>{record.user.display_name || record.user.username}</strong><small>{friendStatus(record)}</small></span>
                      </button>
                    </ProfileHoverCard>
                  ))}
                  {filteredFriends.length === 0 && <div className="hr-navigation-empty">
                    <Users size={20} />
                    <span>{friends.friends.length ? 'Ничего не найдено.' : 'Список друзей пока пуст.'}</span>
                    <button type="button" className="link" onClick={onOpenFriends}>Открыть друзей</button>
                  </div>}
                </div>
                <section className="hr-navigation-conversations">
                  <div className="hr-navigation-section-title">Переписки</div>
                  {conversations.map((conversation) => {
                    const person = conversation.counterpart || conversation.participants.find((participant) => participant.id !== userId);
                    const group = conversation.type === 'group' || conversation.participants.length > 2;
                    const title = group ? conversation.title || 'Групповая беседа' : person?.display_name || person?.username || 'Диалог';
                    const preview = conversation.last_message?.content?.trim() || (conversation.last_message ? 'Вложение' : 'Нет сообщений');
                    return <button key={conversation.id} type="button"
                      className={activeTabId === `dm:${conversation.id}` ? 'hr-navigation-conversation active' : 'hr-navigation-conversation'}
                      onClick={() => onOpenConversation(conversation)}>
                      {group || !person ? <span className="hr-navigation-group-avatar"><Users size={16} /></span> : <Avatar user={person} size={32} showStatus />}
                      <span><strong>{title}</strong><small>{preview}</small></span>
                    </button>;
                  })}
                  {conversations.length === 0 && <p className="hr-navigation-conversations-empty">Переписок пока нет.</p>}
                </section>
              </div>
            </section>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}
