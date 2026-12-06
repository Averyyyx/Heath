import { useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type { Server, User } from '../../types';
import { apiFetch } from '../../lib/api';
import { Avatar } from '../Avatar';
import './ServerMemberManagement.css';

export type ServerMember = {
  id: number;
  user: User;
  role: string;
  nickname?: string;
  roles: Array<{ id: number; name: string; color: string; position: number }>;
};

type MemberContext = { x: number; y: number; member: ServerMember };

type ServerMemberManagementProps = {
  members: ServerMember[];
  server: Server | null;
  userId: number;
  canManageMembers: boolean;
  canManageRoles: boolean;
  activeServerIdRef: MutableRefObject<number | null>;
  setServerMembers: Dispatch<SetStateAction<ServerMember[]>>;
  onError: (message: string) => void;
};

export function ServerMemberManagement({
  members,
  server,
  userId,
  canManageMembers,
  canManageRoles,
  activeServerIdRef,
  setServerMembers,
  onError
}: ServerMemberManagementProps) {
  const [context, setContext] = useState<MemberContext | null>(null);
  const [busy, setBusy] = useState(false);

  async function updateRole(member: ServerMember, roleId: number) {
    if (!server || busy) return;
    const serverId = server.id;
    const role = server.roles.find((item) => item.id === roleId);
    if (!role || role.is_default || role.can_manage === false) return;
    const assigned = member.roles.some((item) => item.id === roleId);
    setBusy(true);
    onError('');
    try {
      const response = await apiFetch(`/api/servers/${serverId}/members/${member.user.id}/roles`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roleId, action: assigned ? 'remove' : 'assign' })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось изменить роль участника.');
      if (activeServerIdRef.current === serverId) {
        setServerMembers(payload.members || []);
        setContext(null);
      }
    } catch (error) {
      onError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function banMember(member: ServerMember) {
    if (!server || busy) return;
    const reason = window.prompt(`Причина блокировки @${member.user.username} (необязательно):`) || '';
    if (!window.confirm(`Заблокировать @${member.user.username} в пространстве «${server.name}»? Он не сможет вступить снова, пока блокировка не снята.`)) return;
    const serverId = server.id;
    setBusy(true);
    onError('');
    try {
      const response = await apiFetch(`/api/servers/${serverId}/members/${member.user.id}/ban`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось заблокировать участника.');
      if (activeServerIdRef.current === serverId) {
        setServerMembers((current) => current.filter((item) => item.user.id !== member.user.id));
        setContext(null);
      }
    } catch (error) {
      onError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function kickMember(member: ServerMember) {
    if (!server || busy) return;
    if (!window.confirm(`Исключить @${member.user.username} из пространства «${server.name}»?`)) return;
    const serverId = server.id;
    setBusy(true);
    onError('');
    try {
      const response = await apiFetch(`/api/servers/${serverId}/members/${member.user.id}/kick`, { method: 'POST' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось исключить участника.');
      if (activeServerIdRef.current === serverId) {
        setServerMembers((current) => current.filter((item) => item.user.id !== member.user.id));
        setContext(null);
      }
    } catch (error) {
      onError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="channel-member-list">
        {members.map((member) => (
          <article key={member.id}
            className={`channel-member-row ${(canManageMembers || canManageRoles) && member.user.id !== userId && member.role !== 'owner' ? 'is-manageable' : ''}`}
            onContextMenu={(event) => {
              if ((!canManageMembers && !canManageRoles) || member.user.id === userId || member.role === 'owner') return;
              event.preventDefault();
              setContext({ x: event.clientX, y: event.clientY, member });
            }}>
            <Avatar user={member.user} size={30} />
            <div>
              <strong>{member.nickname || member.user.display_name || member.user.username}</strong>
              <small>@{member.user.username}</small>
              <div className="channel-member-roles">
                {member.role === 'owner' && <span className="owner-role">Владелец</span>}
                {member.roles.map((role) => <span key={role.id} style={{ color: role.color }}>{role.name}</span>)}
              </div>
            </div>
          </article>
        ))}
        {members.length === 0 && <p className="muted">Список участников пуст.</p>}
      </div>
      {context && (
        <div className="message-context-backdrop" onPointerDown={() => setContext(null)}>
          <div className="hr-context-menu hr-member-context-menu" style={{
            left: Math.max(8, Math.min(context.x, window.innerWidth - 250)),
            top: Math.max(8, Math.min(context.y, window.innerHeight - 420))
          }} onPointerDown={(event) => event.stopPropagation()}>
            <div className="hr-member-context-heading">
              <strong>{context.member.nickname || context.member.user.display_name || context.member.user.username}</strong>
              <small>@{context.member.user.username}</small>
            </div>
            {canManageRoles && server && server.roles.some((role) => !role.is_default && role.can_manage !== false) && (
              <div className="hr-member-role-actions">
                <small>Роли участника</small>
                {server.roles.filter((role) => !role.is_default && role.can_manage !== false).map((role) => {
                  const assigned = context.member.roles.some((item) => item.id === role.id);
                  return <button key={role.id} type="button" className="context-menu-action" disabled={busy}
                    aria-pressed={assigned} onClick={() => void updateRole(context.member, role.id)}>
                    <span className="hr-member-role-check">{assigned ? '✓' : '+'}</span>
                    <span style={{ color: role.color }}>{role.name}</span>
                    <span className="hr-member-role-state">{assigned ? 'Назначена' : 'Назначить'}</span>
                  </button>;
                })}
              </div>
            )}
            {canManageMembers && <button type="button" className="danger" disabled={busy} onClick={() => void kickMember(context.member)}>
              {busy ? 'Выполняется…' : 'Исключить из пространства'}
            </button>}
            {canManageMembers && <button type="button" className="danger" disabled={busy} onClick={() => void banMember(context.member)}>
              Заблокировать в пространстве
            </button>}
          </div>
        </div>
      )}
    </>
  );
}
