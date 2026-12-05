import { useState } from 'react';
import { apiFetch } from '../../lib/api';
import { Input, Select } from '../../components/ui';
import type { Channel, Server } from '../../types';

type Props = {
  server: Server;
  channel: Channel;
  onRefresh: () => Promise<void>;
};

type Status = { type: 'idle' | 'loading' | 'success' | 'error'; message?: string };

const FLAGS = [
  { label: 'Просмотр', value: 1 << 4 },
  { label: 'Отправка сообщений', value: 1 << 5 },
  { label: 'Управление сообщениями', value: 1 << 6 },
  { label: 'Вход в голос', value: 1 << 7 },
  { label: 'Говорить', value: 1 << 8 },
  { label: 'Трансляция', value: 1 << 9 },
  { label: 'Приоритетный голос', value: 1 << 10 }
];

export function ChannelOverrideEditor({ server, channel, onRefresh }: Props) {
  const [draft, setDraft] = useState<{ roleId: number | ''; allow: number; deny: number }>({ roleId: '', allow: 0, deny: 0 });
  const [status, setStatus] = useState<Status>({ type: 'idle' });
  const overrides = channel.overrides || [];

  async function saveOverride() {
    if (!draft.roleId) {
      setStatus({ type: 'error', message: 'Выберите роль для override.' });
      return;
    }
    setStatus({ type: 'loading', message: 'Обновляем права…' });
    try {
      const response = await apiFetch(`/api/servers/${server.id}/channels/${channel.id}/permissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetType: 'role', targetId: draft.roleId, allow: draft.allow, deny: draft.deny })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось обновить права');
      }
      await onRefresh();
      setDraft((current) => ({ ...current, allow: 0, deny: 0 }));
      setStatus({ type: 'success', message: 'Права обновлены' });
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
    }
  }

  async function removeOverride(targetId: number) {
    setStatus({ type: 'loading', message: 'Сбрасываем override…' });
    try {
      const response = await apiFetch(`/api/servers/${server.id}/channels/${channel.id}/permissions`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetType: 'role', targetId })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось удалить override');
      }
      await onRefresh();
      setStatus({ type: 'success', message: 'Override удалён' });
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
    }
  }

  return (
    <div className="override-section">
      <strong>Переопределения</strong>
      {overrides.filter((override) => override.target_type === 'role').length === 0 && <p className="muted small">Пока нет кастомных прав.</p>}
      {overrides.filter((override) => override.target_type === 'role').map((override) => {
        const role = server.roles.find((item) => item.id === override.target_id);
        const allowLabels = FLAGS.filter((flag) => override.allow & flag.value).map((flag) => flag.label);
        const denyLabels = FLAGS.filter((flag) => override.deny & flag.value).map((flag) => flag.label);
        return (
          <div key={`${channel.id}-${override.target_id}`} className="override-row">
            <div>
              <strong>{role?.name || `Role ${override.target_id}`}</strong>
              <small>Allow: {allowLabels.length ? allowLabels.join(', ') : '—'} · Deny: {denyLabels.length ? denyLabels.join(', ') : '—'}</small>
            </div>
            <button className="ghost-icon" type="button" disabled={status.type === 'loading'} onClick={() => void removeOverride(override.target_id)}>✕</button>
          </div>
        );
      })}
      <div className="override-form">
        <Select value={draft.roleId || ''} onChange={(event) => setDraft((current) => ({ ...current, roleId: event.target.value ? Number(event.target.value) : '' }))}>
          <option value="">Роль…</option>
          {server.roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
        </Select>
        <div className="override-flag-grid">
          {FLAGS.map((flag) => (
            <div key={`${channel.id}-allow-${flag.value}`}>
              <label>
                <Input type="checkbox" checked={Boolean(draft.allow & flag.value)} onChange={() => setDraft((current) => ({ allow: current.allow ^ flag.value, deny: current.deny & ~flag.value, roleId: current.roleId }))} />
                Allow {flag.label}
              </label>
              <label>
                <Input type="checkbox" checked={Boolean(draft.deny & flag.value)} onChange={() => setDraft((current) => ({ deny: current.deny ^ flag.value, allow: current.allow & ~flag.value, roleId: current.roleId }))} />
                Deny {flag.label}
              </label>
            </div>
          ))}
        </div>
        <button className="ghost tiny" type="button" disabled={status.type === 'loading'} onClick={() => void saveOverride()}>Сохранить override</button>
      </div>
      {status.message && <p className={`status ${status.type}`}>{status.message}</p>}
    </div>
  );
}
