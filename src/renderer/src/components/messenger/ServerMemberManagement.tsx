import { useEffect, useState, type MutableRefObject } from 'react';
import type { Server, User } from '../../types';
import { X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { hasServerPermission, SERVER_PERMISSION } from '../../lib/server-permissions';
import { Avatar } from '../Avatar';
import './ServerMemberManagement.css';
import { askConfirm, askText } from '../../features/dialogs/dialogs';

type ServerMember = {
  id: number;
  user: User;
  role: string;
  nickname?: string;
  roles: Array<{ id: number; name: string; color: string; gradient_color: string; animation: 'none' | 'shimmer' | 'pulse'; font_family: 'default' | 'serif' | 'mono'; position: number }>;
};
type MemberContext = { x: number; y: number; member: ServerMember };
type Props = {
  visible: boolean;
  server: Server | null;
  userId: number;
  onClose: () => void;
  activeServerIdRef: MutableRefObject<number | null>;
};

export function ServerMemberManagement({ visible, server, userId, onClose, activeServerIdRef }: Props) {
  const [members, setMembers] = useState<ServerMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [context, setContext] = useState<MemberContext | null>(null);
  const [busy, setBusy] = useState(false);
  const canManageMembers = Boolean(server && (server.owner_id === userId
    || hasServerPermission(server.current_permissions || 0, SERVER_PERMISSION.MANAGE_SERVER)));
  const canManageRoles = Boolean(server && hasServerPermission(
    server.current_permissions || 0, SERVER_PERMISSION.MANAGE_ROLES
  ));

  useEffect(() => {
    setContext(null);
  }, [visible, server?.id]);

  useEffect(() => {
    if (!visible || !server) return;
    let cancelled = false;
    setMembers([]);
    setLoading(true);
    setError('');
    apiFetch(`/api/servers/${server.id}/members`)
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || 'Не удалось загрузить участников.');
        if (!cancelled) setMembers(payload.members || []);
      })
      .catch((reason) => { if (!cancelled) setError((reason as Error).message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [visible, server?.id]);

  async function updateRole(member: ServerMember, roleId: number) {
    if (!server || busy) return;
    const serverId = server.id;
    const role = server.roles.find((item) => item.id === roleId);
    if (!role || role.is_default || role.can_manage === false) return;
    const assigned = member.roles.some((item) => item.id === roleId);
    setBusy(true);
    setError('');
    try {
      const response = await apiFetch(`/api/servers/${serverId}/members/${member.user.id}/roles`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roleId, action: assigned ? 'remove' : 'assign' })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось изменить роль участника.');
      if (activeServerIdRef.current === serverId) {
        setMembers(payload.members || []);
        setContext(null);
      }
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function banMember(member: ServerMember) {
    if (!server || busy) return;
    const enteredReason = await askText(`Он не сможет вступить в «${server.name}», пока блокировка не снята.`, { title: `Заблокировать @${member.user.username}`, placeholder: 'Причина (необязательно)', confirmLabel: 'Заблокировать' });
    if (enteredReason === null) return;
    const reason = enteredReason.trim();
    const serverId = server.id;
    setBusy(true);
    setError('');
    try {
      const response = await apiFetch(`/api/servers/${serverId}/members/${member.user.id}/ban`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось заблокировать участника.');
      if (activeServerIdRef.current === serverId) {
        setMembers((current) => current.filter((item) => item.user.id !== member.user.id));
        setContext(null);
      }
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function kickMember(member: ServerMember) {
    if (!server || busy) return;
    if (!(await askConfirm(`Исключить @${member.user.username} из пространства «${server.name}»?`, { confirmLabel: 'Исключить', danger: true }))) return;
    const serverId = server.id;
    setBusy(true);
    setError('');
    try {
      const response = await apiFetch(`/api/servers/${serverId}/members/${member.user.id}/kick`, { method: 'POST' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось исключить участника.');
      if (activeServerIdRef.current === serverId) {
        setMembers((current) => current.filter((item) => item.user.id !== member.user.id));
        setContext(null);
      }
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!visible || !server) return null;

  return (
    <aside className="channel-members-panel">
      <header><strong>Участники</strong><button type="button" className="ghost-icon" aria-label="Закрыть участников"
        data-tooltip="Закрыть" onClick={onClose}><X size={15} /></button></header>
      {loading && <p className="muted">Загружаем участников…</p>}
      {error && <p className="status error">{error}</p>}
      {!loading && !error && <div className="channel-member-list">
        {members.map((member) => (
          <article key={member.id}
            className={`channel-member-row ${(canManageMembers || canManageRoles) && member.user.id !== userId && member.role !== 'owner' ? 'is-manageable' : ''}`}
            onContextMenu={(event) => {
              if ((!canManageMembers && !canManageRoles) || member.user.id === userId || member.role === 'owner') return;
              event.preventDefault();
              setContext({ x: event.clientX, y: event.clientY, member });
            }}>
            <Avatar user={member.user} size={30} />
            <div><strong>{member.nickname || member.user.display_name || member.user.username}</strong>
              <small>@{member.user.username}</small>
              <div className="channel-member-roles">
                {member.role === 'owner' && <span className="owner-role">Владелец</span>}
                {member.roles.map((role) => <span key={role.id} className="role-style-tag" data-animation={role.animation} style={{ color: '#fff', background: role.gradient_color ? 'linear-gradient(110deg, ' + role.color + ', ' + role.gradient_color + ')' : role.color, fontFamily: role.font_family === 'serif' ? 'Georgia, serif' : role.font_family === 'mono' ? 'ui-monospace, monospace' : 'inherit' }}>{role.name}</span>)}
              </div>
            </div>
          </article>
        ))}
        {members.length === 0 && <p className="muted">Список участников пуст.</p>}
      </div>}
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
                    <span className="role-style-tag" data-animation={role.animation} style={{ color: '#fff', background: role.gradient_color ? 'linear-gradient(110deg, ' + role.color + ', ' + role.gradient_color + ')' : role.color, fontFamily: role.font_family === 'serif' ? 'Georgia, serif' : role.font_family === 'mono' ? 'ui-monospace, monospace' : 'inherit' }}>{role.name}</span>
                    <span className="hr-member-role-state">{assigned ? 'Назначена' : 'Назначить'}</span>
                  </button>;
                })}
              </div>
            )}
            {canManageMembers && <button type="button" className="danger" disabled={busy}
              onClick={() => void kickMember(context.member)}>{busy ? 'Выполняется…' : 'Исключить из пространства'}</button>}
            {canManageMembers && <button type="button" className="danger" disabled={busy}
              onClick={() => void banMember(context.member)}>Заблокировать в пространстве</button>}
          </div>
        </div>
      )}
    </aside>
  );
}
