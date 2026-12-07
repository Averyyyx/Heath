import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { Button, Input } from '../ui';
import { apiFetch } from '../../lib/api';
import { askConfirm, showAlert } from '../../features/dialogs/dialogs';
import { ServerBadge } from '../../features/server-badges/ServerBadge';
import type { Server } from '../../types';

type Row = { id: number; name: string; badge: NonNullable<Server['badge']>; owner_username: string; member_count: number };

export function DeveloperServerBadges() {
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);

  async function search(value: string) {
    const response = await apiFetch(`/api/admin/server-badges?q=${encodeURIComponent(value)}`);
    const data = await response.json().catch(() => ({}));
    if (response.ok) setRows(Array.isArray(data.servers) ? data.servers : []);
  }
  useEffect(() => { void search(''); }, []);

  async function change(row: Row, badge: 'verified' | '') {
    const ok = await askConfirm(badge ? `Выдать галочку «${row.name}»?` : `Снять значок с «${row.name}»?`, { confirmLabel: badge ? 'Выдать' : 'Снять', danger: !badge });
    if (!ok) return;
    setBusyId(row.id);
    try {
      const response = await apiFetch(`/api/admin/servers/${row.id}/badge`, badge
        ? { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ badge }) }
        : { method: 'DELETE' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Не удалось изменить значок.');
      setRows((current) => current.map((item) => item.id === row.id ? { ...item, badge } : item));
    } catch (error) {
      void showAlert((error as Error).message);
    } finally { setBusyId(null); }
  }

  return (
    <section className="hr-developer-badges">
      <div className="hr-developer-user-heading"><strong>Значки серверов</strong><span>Выдаёт только разработчик</span></div>
      <form className="hr-developer-search" onSubmit={(event) => { event.preventDefault(); void search(query.trim()); }}>
        <Input value={query} maxLength={80} placeholder="Название или ID пространства" onChange={(event) => setQuery(event.target.value)} />
        <Button type="submit" variant="primary"><Search size={14} />Найти</Button>
      </form>
      {rows.map((row) => (
        <article key={row.id} className="hr-developer-user">
          <div><strong>{row.name}<ServerBadge badge={row.badge} /></strong><small>ID {row.id} · владелец @{row.owner_username} · {row.member_count} уч.</small></div>
          {row.badge
            ? <Button variant="secondary" size="sm" disabled={busyId === row.id} onClick={() => void change(row, '')}>Снять значок</Button>
            : <Button variant="primary" size="sm" disabled={busyId === row.id} onClick={() => void change(row, 'verified')}>Выдать галочку</Button>}
        </article>
      ))}
      {!rows.length && <p className="muted small">Пространства не найдены.</p>}
    </section>
  );
}
