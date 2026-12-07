import { useEffect, useState } from 'react';
import { AlertTriangle, Crown, Trash2 } from 'lucide-react';
import { Input } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import { askConfirm, askText } from '../dialogs/dialogs';
import type { Server } from '../../types';

type Member = { user: { id: number; username: string; display_name?: string | null } };
type Props = { server: Server; userId: number; onDeleted: () => void; onOwnershipTransferred: () => void };

export function ServerDangerZone({ server, userId, onDeleted, onOwnershipTransferred }: Props) {
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/servers/' + server.id + '/members')
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || 'Не удалось загрузить участников.');
        if (!cancelled) setMembers(payload.members || []);
      })
      .catch((cause) => { if (!cancelled) setError((cause as Error).message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [server.id]);

  async function transferOwnership(member: Member) {
    if (busy) return;
    const label = member.user.display_name || member.user.username;
    if (!(await askConfirm('Передать владение пространством «' + server.name + '» пользователю ' + label + '? После передачи у вас больше не будет прав владельца.', { confirmLabel: 'Передать владение', danger: true }))) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await apiFetch('/api/servers/' + server.id + '/transfer-ownership', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newOwnerId: member.user.id })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось передать владение.');
      setNotice('Владение передано. Обновляем права доступа…');
      onOwnershipTransferred();
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  async function deleteServer() {
    if (busy) return;
    const typed = await askText('Это действие необратимо: будут удалены каналы, сообщения, приглашения, роли и вложения пространства. Для подтверждения введи точное название.', {
      title: 'Удалить «' + server.name + '»',
      placeholder: server.name,
      confirmLabel: 'Удалить пространство'
    });
    if (typed === null) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await apiFetch('/api/servers/' + server.id + '/delete', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmName: typed })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось удалить пространство.');
      onDeleted();
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  if (Number(server.owner_id) !== Number(userId)) {
    return <section className="manager-card"><p className="muted">Опасная зона доступна только владельцу пространства.</p></section>;
  }

  return (
    <section className="manager-card hr-server-danger-zone">
      <header><AlertTriangle size={18} /><div><h3>Опасная зона</h3><p className="muted">Действия, которые меняют владение или удаляют данные пространства.</p></div></header>
      <div className="hr-server-danger-action">
        <div><strong><Crown size={15} /> Передача владения</strong><p>Новый владелец получит полный контроль над пространством.</p></div>
        {loading ? <p className="muted">Загружаем участников…</p> : members.filter((member) => member.user.id !== userId).map((member) => (
          <div className="hr-server-danger-member" key={member.user.id}>
            <span>{member.user.display_name || member.user.username} <small>@{member.user.username}</small></span>
            <button type="button" className="ghost" disabled={busy} onClick={() => void transferOwnership(member)}>Передать</button>
          </div>
        ))}
        {!loading && members.filter((member) => member.user.id !== userId).length === 0 && <p className="muted">Передать владение пока некому: в пространстве нет других участников.</p>}
      </div>
      <div className="hr-server-danger-action destructive">
        <div><strong><Trash2 size={15} /> Удаление пространства</strong><p>Удалит пространство, его сообщения, каналы, роли, приглашения и загруженные файлы. Отменить это действие нельзя.</p></div>
        <button type="button" className="danger" disabled={busy} onClick={() => void deleteServer()}>Удалить пространство</button>
      </div>
      {error && <p className="status error">{error}</p>}
      {notice && <p className="status success">{notice}</p>}
    </section>
  );
}
