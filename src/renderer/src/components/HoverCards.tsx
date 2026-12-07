'use client';
import type { ReactNode } from 'react';
import { BadgeCheck, Handshake, UserRound, Users } from 'lucide-react';
import { Avatar } from './Avatar';
import { ServerBadge } from '../features/server-badges/ServerBadge';
import type { Server, User } from '../types';
import './HoverCards.css';

function badgeLabel(badge: string) {
  if (badge === 'dev') return 'Разработчик Hearth';
  if (badge === 'confirmed') return 'Подтверждённый аккаунт';
  if (badge === 'partner') return 'Партнёр Hearth';
  if (badge === 'premium') return 'Hearth Plus';
  return badge;
}

export function ProfileHoverCard({ user, children }: { user: User; children: ReactNode }) {
  const status = user.custom_status || ({
    online: 'В сети', idle: 'Неактивен', dnd: 'Не беспокоить', invisible: 'Не в сети', offline: 'Не в сети'
  }[user.status] || 'Не в сети');
  return (
    <span className="hr-hover-card-anchor hr-profile-hover-anchor">
      {children}
      <span className="hr-hover-card hr-profile-hover-card" role="tooltip">
        <span className="hr-profile-hover-banner" />
        <span className="hr-profile-hover-body">
          <Avatar user={user} size={48} showStatus />
          <strong>{user.display_name || user.username}</strong>
          <small>@{user.username}</small>
          <span className="hr-profile-hover-status">{status}</span>
          {user.bio && <span className="hr-profile-hover-bio">{user.bio}</span>}
          {!!user.badges?.length && <span className="hr-profile-hover-badges">
            {user.badges.map((badge) => <span key={badge} className="hr-profile-hover-badge">
              {badge === 'partner' ? <Handshake size={12} /> : <BadgeCheck size={12} />}
              {badgeLabel(badge)}
            </span>)}
          </span>}
        </span>
      </span>
    </span>
  );
}

export function ServerHoverCard({ server, children }: { server: Server; children: ReactNode }) {
  const imageUrl = server.icon.startsWith('http') || server.icon.startsWith('data:image/');
  return (
    <span className="hr-hover-card-anchor hr-server-hover-anchor">
      {children}
      <span className="hr-hover-card hr-server-hover-card" role="tooltip">
        <span className="hr-server-hover-top">
          <span className="hr-server-hover-icon">
            {imageUrl ? <img src={server.icon} alt="" /> : server.icon || <Users size={20} />}
          </span>
          <span><strong>{server.name}</strong><small>{server.role === 'owner' ? 'Владелец пространства' : 'Участник пространства'}</small></span>
          <ServerBadge badge={server.badge} />
        </span>
        {server.description && <span className="hr-server-hover-description">{server.description}</span>}
        <span className="hr-server-hover-footer"><UserRound size={13} /> {server.channels.length} каналов</span>
      </span>
    </span>
  );
}
