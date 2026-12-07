import { useEffect, useState } from 'react';
import { Activity, RefreshCw } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { Server } from '../../types';

type Entry = {
  id: number; action: string; target_type: string; target_id: number | null;
  details: Record<string, unknown>; created_at: string; actor_id: number;
  actor_username?: string | null; actor_display_name?: string | null;
};
type Props = { server: Server };

const ACTION_LABELS: Record<string, string> = {
  'server.profile.updated': 'Изменён профиль пространства',
  'server.settings.updated': 'Изменены настройки пространства',
  'server.role.created': 'Создана роль',
  'server.role.updated': 'Изменена роль',
  'server.role.deleted': 'Удалена роль',
  'server.owner.transferred': 'Передано владение',
  'server.deleted': 'Удалено пространство',
  'server.invite.created': 'Создано приглашение',
  'server.invite.revoked': 'Отозвано приглашение',
  'server.member.banned': 'Участник заблокирован',
  'server.member.joined': 'Участник вступил',
  'server.member.left': 'Участник покинул пространство',
  'server.member.unbanned': 'С участника снята блокировка',
  'server.member.kicked': 'Участник исключён',
  'server.member.role.assigned': 'Участнику назначена роль',
  'server.member.role.removed': 'У участника снята роль',
  'server.channel.created': 'Создан канал',
  'server.channel.updated': 'Изменены настройки канала',
  'server.channel.deleted': 'Удалён канал',
  'server.channels.reordered': 'Изменён порядок каналов',
  'server.channel.permission.updated': 'Изменены разрешения канала',
  'server.channel.permission.deleted': 'Удалены разрешения канала'
};

export function ServerAuditLog({ server }: Props) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true); setError('');
    try {
      const response = await apiFetch('/api/servers/' + server.id + '/audit-log?limit=100');
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось загрузить журнал аудита.');
      setEntries(payload.entries || []);
    } catch (cause) {
      setError((cause as Error).message);
    } finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, [server.id]);

  return (
    <section className="manager-card hr-server-audit">
      <header><Activity size={18} /><div><h3>Журнал аудита</h3><p className="muted">Последние действия по управлению пространством · до 100 записей</p></div>
        <button type="button" className="ghost-icon" aria-label="Обновить журнал" data-tooltip="Обновить" disabled={loading} onClick={() => void load()}><RefreshCw size={15} /></button>
      </header>
      {loading && <p className="muted">Загружаем журнал…</p>}
      {error && <p className="status error">{error}</p>}
      {!loading && !error && !entries.length && <p className="muted">Пока нет записей аудита.</p>}
      {!loading && !error && entries.map((entry) => (
        <article className="hr-server-audit-entry" key={entry.id}>
          <div><strong>{ACTION_LABELS[entry.action] || entry.action}</strong>
            <small>{entry.actor_display_name || entry.actor_username || ('Пользователь #' + entry.actor_id)} · {new Date(entry.created_at).toLocaleString('ru-RU')}</small>
          </div>
          {typeof entry.details?.name === 'string' && <span>{entry.details.name}</span>}
          {Array.isArray(entry.details?.fields) && <small>Поля: {(entry.details.fields as string[]).join(', ')}</small>}
        </article>
      ))}
    </section>
  );
}
