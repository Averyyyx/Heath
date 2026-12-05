import { useState } from 'react';
import type { MouseEvent } from 'react';
import { ChevronDown, ChevronRight, Lock, MicOff, HeadphoneOff, Plus, Settings, Volume2 } from 'lucide-react';
import { Avatar } from '../../components/Avatar';
import { HashIcon, type SidebarPin } from '../../components/AppChrome';
import { hasServerPermission, SERVER_PERMISSION } from '../../lib/server-permissions';
import type { Channel, Server } from '../../types';

type VoiceMember = {
  user: { id: number; username: string; display_name: string; avatar_url: string; avatar_color?: string };
  muted: boolean;
  deafened: boolean;
};

type Props = {
  server: Server;
  expanded: boolean;
  activeTabId: string;
  unreadChannelCounts: Record<number, number>;
  unreadChannelMentionCounts: Record<number, number>;
  voiceParticipantsByChannel: Record<number, VoiceMember[]>;
  voiceSpeakingByChannel: Record<number, number[]>;
  onCreateChannel: (server: Server, categoryId?: number) => void;
  onOpenChannelSettings: (target: SidebarPin) => void;
  onSelectTextChannel: (server: Server, channelId: number, background: boolean) => void;
  onOpenVoiceChannel: (server: Server, channelId: number) => void;
  onChannelContextMenu: (event: MouseEvent, target: SidebarPin) => void;
};

export function ServerChannelTree({
  server, expanded, activeTabId, unreadChannelCounts, unreadChannelMentionCounts,
  voiceParticipantsByChannel, voiceSpeakingByChannel, onCreateChannel, onOpenChannelSettings,
  onSelectTextChannel, onOpenVoiceChannel, onChannelContextMenu
}: Props) {
  const [collapsedCategoriesByServer, setCollapsedCategoriesByServer] = useState<Record<number, number[]>>({});
  const collapsedCategories = collapsedCategoriesByServer[server.id] || [];
  if (!expanded) return null;
  const canManageChannels = hasServerPermission(server.current_permissions || 0, SERVER_PERMISSION.MANAGE_CHANNELS);

  function renderChannel(channel: Channel) {
    const target: SidebarPin = {
      id: `channel:${channel.id}`, kind: 'channel', title: `${channel.name} · ${server.name}`,
      targetId: channel.id, serverId: server.id, channelId: channel.id
    };
    if (channel.type === 'voice') {
      const members = voiceParticipantsByChannel[channel.id] || [];
      const active = activeTabId === `voice:${channel.id}`;
      const canConnect = channel.canConnect !== false;
      return <div key={channel.id} className={`sidebar-voice-channel ${canConnect ? '' : 'locked'}`}>
        <button type="button" disabled={!canConnect} className={`sidebar-row voice-channel-row ${active ? 'active' : ''}`}
          onClick={() => onOpenVoiceChannel(server, channel.id)}
          data-tooltip={canConnect ? `Войти в голосовой канал ${channel.name}` : 'Нет права подключаться к этому каналу'}>
          {canConnect ? <Volume2 size={14} /> : <Lock size={14} />}
          <span className="sidebar-row-text"><strong>{channel.name}</strong></span>
          <small>{canConnect ? `${members.length}/${channel.user_limit || 8}` : 'Нет доступа'}</small>
        </button>
        {members.map((member) => <div key={member.user.id} className={voiceSpeakingByChannel[channel.id]?.includes(member.user.id) ? 'sidebar-voice-member speaking' : 'sidebar-voice-member'}>
          <Avatar user={member.user} size={24} />
          <span>{member.user.display_name || member.user.username}</span>
          {member.muted && <MicOff size={12} />}
          {member.deafened && <HeadphoneOff size={12} />}
        </div>)}
      </div>;
    }
    const canView = channel.canView !== false;
    return <button type="button" key={channel.id} disabled={!canView}
      className={`sidebar-row channel-row ${activeTabId === target.id ? 'active' : ''} ${!canView ? 'locked' : ''} ${unreadChannelCounts[channel.id] ? 'has-unread' : ''} ${unreadChannelMentionCounts[channel.id] ? 'has-mention' : ''}`}
      data-tooltip={canView ? undefined : 'Нет права просматривать этот канал'}
      onClick={(event) => { if (canView) onSelectTextChannel(server, channel.id, event.ctrlKey || event.metaKey); }}
      onAuxClick={(event) => { if (event.button === 1) { event.preventDefault(); onSelectTextChannel(server, channel.id, true); } }}
      onContextMenu={(event) => onChannelContextMenu(event, target)}>
      {canView ? <HashIcon /> : <Lock size={14} />}<span className="sidebar-row-text"><strong>{channel.name}</strong></span>
      {unreadChannelCounts[channel.id] > 0 && <span className="sidebar-count-badge" data-tooltip={`${unreadChannelCounts[channel.id]} новых сообщений`}>{unreadChannelCounts[channel.id] > 99 ? '99+' : unreadChannelCounts[channel.id]}</span>}
      {unreadChannelMentionCounts[channel.id] > 0 && <span className="sidebar-mention-badge" data-tooltip={`${unreadChannelMentionCounts[channel.id]} упоминаний`}>@{unreadChannelMentionCounts[channel.id] > 99 ? '99+' : unreadChannelMentionCounts[channel.id]}</span>}
    </button>;
  }

  return <>
    {server.channels.filter((channel) => channel.type !== 'category' && !channel.category_id && (canManageChannels || channel.canView !== false)).map(renderChannel)}
    {server.channels.filter((channel) => channel.type === 'category').map((category) => {
      const categoryChannels = server.channels.filter((channel) => channel.category_id === category.id && (canManageChannels || channel.canView !== false));
      if (!canManageChannels && categoryChannels.length === 0) return null;
      const collapsed = collapsedCategories.includes(category.id);
      const categoryTarget: SidebarPin = {
        id: `channel:${category.id}`, kind: 'channel', title: `${category.name} · ${server.name}`,
        targetId: category.id, serverId: server.id, channelId: category.id
      };
      return <section className="sidebar-channel-category" key={category.id}>
        <header className="sidebar-channel-category-heading">
          <button type="button" className="sidebar-channel-category-toggle"
            onClick={() => setCollapsedCategoriesByServer((current) => {
              const collapsed = current[server.id] || [];
              return { ...current, [server.id]: collapsed.includes(category.id) ? collapsed.filter((id) => id !== category.id) : [...collapsed, category.id] };
            })}>
            {collapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
            <strong>{category.name}</strong>
          </button>
          {canManageChannels && <>
            <button type="button" className="ghost-icon" aria-label={`Настройки категории ${category.name}`} data-tooltip="Настройки категории" onClick={() => onOpenChannelSettings(categoryTarget)}><Settings size={13} /></button>
            <button type="button" className="ghost-icon" aria-label={`Создать канал в категории ${category.name}`} data-tooltip="Создать канал в категории" onClick={() => onCreateChannel(server, category.id)}><Plus size={13} /></button>
          </>}
        </header>
        {!collapsed && categoryChannels.map(renderChannel)}
      </section>;
    })}
  </>;
}
