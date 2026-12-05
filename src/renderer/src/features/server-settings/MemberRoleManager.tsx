import { useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import { Input } from '../../components/ui';
import './MemberRoleManager.css';
import { apiFetch } from '../../lib/api';
import type { Server } from '../../types';

type MemberRole = { id: number; name: string; color: string; position: number };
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

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    apiFetch(`/api/servers/${server.id}/members`)
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || 'Не удалось загрузить участников.');
        if (!cancelled) setMembers(payload.members || []);
      })
      .catch((cause) => { if (!cancelled) setError((cause as Error).message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [server.id, server.roles]);

  async function toggleRole(member: Member, role: MemberRole, assigned: boolean) {
    const key = `${member.user.id}:${role.id}`;
    setBusyKey(key);
    setError('');
    try {
      const response = await apiFetch(`/api/servers/${server.id}/members/${member.user.id}/roles`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roleId: role.id, action: assigned ? 'remove' : 'assign' })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось изменить роли участника.');
      setMembers(payload.members || []);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusyKey('');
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
                <label key={role.id} style={{ color: role.color }}>
                  <Input type="checkbox" checked={assigned} disabled={Boolean(busyKey)} onChange={() => void toggleRole(member, role, assigned)} />
                  {role.name}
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
