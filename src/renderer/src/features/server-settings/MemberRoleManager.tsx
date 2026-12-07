import { useEffect, useRef, useState } from 'react';
import { Users } from 'lucide-react';
import { Checkbox } from '../../components/ui';
import './MemberRoleManager.css';
import { apiFetch } from '../../lib/api';
import type { Server } from '../../types';

type MemberRole = { id: number; name: string; color: string; gradient_color: string; animation: 'none' | 'shimmer' | 'pulse'; font_family: 'default' | 'serif' | 'mono'; position: number };
type Member = {
  id: number;
  user: { id: number; username: string; display_name: string; avatar_url: string };
  roles: MemberRole[];
};

type Props = { server: Server };

export function MemberRoleManager({ server }: Props) {
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState('');
  const [error, setError] = useState('');
  const activeServerId = useRef(server.id);
  const requestSequence = useRef(0);
  activeServerId.current = server.id;

  useEffect(() => {
    const requestId = ++requestSequence.current;
    let cancelled = false;
    setLoading(true);
    setBusyKey('');
    setError('');
    apiFetch(`/api/servers/${server.id}/members`)
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || 'Не удалось загрузить участников.');
        if (!cancelled && activeServerId.current === server.id && requestSequence.current === requestId) {
          setMembers(payload.members || []);
        }
      })
      .catch((cause) => {
        if (!cancelled && activeServerId.current === server.id && requestSequence.current === requestId) {
          setError((cause as Error).message);
        }
      })
      .finally(() => {
        if (!cancelled && activeServerId.current === server.id && requestSequence.current === requestId) {
          setLoading(false);
        }
      });
    return () => { cancelled = true; };
  }, [server.id, server.roles]);

  async function toggleRole(member: Member, role: MemberRole, assigned: boolean) {
    const serverId = server.id;
    const requestId = ++requestSequence.current;
    const key = `${member.user.id}:${role.id}`;
    setBusyKey(key);
    setError('');
    try {
      const response = await apiFetch(`/api/servers/${serverId}/members/${member.user.id}/roles`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roleId: role.id, action: assigned ? 'remove' : 'assign' })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось изменить роли участника.');
      if (activeServerId.current === serverId && requestSequence.current === requestId) {
        setMembers(payload.members || []);
      }
    } catch (cause) {
      if (activeServerId.current === serverId && requestSequence.current === requestId) {
        setError((cause as Error).message);
      }
    } finally {
      if (activeServerId.current === serverId && requestSequence.current === requestId) {
        setBusyKey('');
      }
    }
  }

  return (
    <section className="manager-card hr-member-role-manager">
      <header>
        <Users size={18} />
        <div><h3>Роли участников</h3><p className="muted">Назначайте и снимайте роли участников пространства.</p></div>
      </header>
      {loading && <p className="muted">Загружаем участников…</p>}
      {!loading && !error && members.length === 0 && <p className="muted">В этом пространстве пока нет участников.</p>}
      {!loading && members.map((member) => (
        <article className="hr-member-role-row" key={member.user.id}>
          <div className="hr-member-role-identity">
            <strong>{member.user.display_name || member.user.username}</strong>
            <small className="muted">@{member.user.username}</small>
          </div>
          <div className="hr-member-role-options">
            {server.roles.filter((role) => !role.is_default && role.can_manage !== false).map((role) => {
              const assigned = member.roles.some((item) => item.id === role.id);
              const key = `${member.user.id}:${role.id}`;
              return (
                <label key={role.id}>
                  <Checkbox checked={assigned} disabled={Boolean(busyKey)} onChange={() => void toggleRole(member, role, assigned)} />
                  <span className="role-style-tag" data-animation={role.animation} style={{ color: '#fff', background: role.gradient_color ? 'linear-gradient(110deg, ' + role.color + ', ' + role.gradient_color + ')' : role.color, fontFamily: role.font_family === 'serif' ? 'Georgia, serif' : role.font_family === 'mono' ? 'ui-monospace, monospace' : 'inherit' }}>{role.name}</span>
                  {busyKey === key && <small className="muted">Сохранение…</small>}
                </label>
              );
            })}
          </div>
        </article>
      ))}
      {error && <p className="status error">{error}</p>}
    </section>
  );
}
