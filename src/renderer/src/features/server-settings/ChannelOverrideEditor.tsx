import { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { Input, Select } from '../../components/ui';
import type { Channel, Server } from '../../types';

type Props = {
  server: Server;
  channel: Channel;
  onRefresh: () => Promise<void>;
};

type Status = { type: 'idle' | 'loading' | 'success' | 'error'; message?: string };
type TargetType = 'role' | 'member';
type MemberOption = { user: { id: number; username: string; display_name: string } };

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
  const [draft, setDraft] = useState<{ targetType: TargetType; targetId: number | ''; allow: number; deny: number }>({
    targetType: 'role', targetId: '', allow: 0, deny: 0
  });
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [status, setStatus] = useState<Status>({ type: 'idle' });
  const overrides = channel.overrides || [];

  useEffect(() => {
    let cancelled = false;
    apiFetch(`/api/servers/${server.id}/members`)
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || 'Не удалось загрузить участников.');
        if (!cancelled) setMembers(payload.members || []);
      })
      .catch((error) => {
        if (!cancelled) setStatus({ type: 'error', message: (error as Error).message });
      });
    return () => { cancelled = true; };
  }, [server.id]);

  async function saveOverride() {
    if (!draft.targetId) {
      setStatus({ type: 'error', message: 'Выберите роль или участника.' });
      return;
    }
    setStatus({ type: 'loading', message: 'Обновляем права…' });
    try {
      const response = await apiFetch(`/api/servers/${server.id}/channels/${channel.id}/permissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: draft.targetType, targetId: draft.targetId, allow: draft.allow, deny: draft.deny
        })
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

  async function removeOverride(targetType: TargetType, targetId: number) {
    setStatus({ type: 'loading', message: 'Сбрасываем override…' });
    try {
      const response = await apiFetch(`/api/servers/${server.id}/channels/${channel.id}/permissions`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetType, targetId })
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

  function targetLabel(targetType: TargetType, targetId: number) {
    if (targetType === 'role') return server.roles.find((role) => role.id === targetId)?.name || `Role ${targetId}`;
    const member = members.find((item) => item.user.id === targetId);
    return member?.user.display_name || member?.user.username || `Member ${targetId}`;
  }

  return (
    <div className="override-section">
      <strong>Переопределения прав</strong>
      {overrides.filter((override) => override.target_type === 'role' || override.target_type === 'member').length === 0 && (
        <p className="muted small">Пока нет индивидуальных переопределений.</p>
      )}
      {overrides.filter((override) => override.target_type === 'role' || override.target_type === 'member').map((override) => {
        const allowLabels = FLAGS.filter((flag) => override.allow & flag.value).map((flag) => flag.label);
        const denyLabels = FLAGS.filter((flag) => override.deny & flag.value).map((flag) => flag.label);
        return (
          <div key={`${channel.id}-${override.target_type}-${override.target_id}`} className="override-row">
            <div>
              <strong>{targetLabel(override.target_type as TargetType, override.target_id)}</strong>
              <small>{override.target_type === 'role' ? 'Роль' : 'Участник'} · Allow: {allowLabels.length ? allowLabels.join(', ') : '—'} · Deny: {denyLabels.length ? denyLabels.join(', ') : '—'}</small>
            </div>
            <button className="ghost-icon" type="button" disabled={status.type === 'loading'} onClick={() => void removeOverride(override.target_type as TargetType, override.target_id)}>✕</button>
          </div>
        );
      })}
      <div className="override-form">
        <Select value={draft.targetType} onChange={(event) => setDraft((current) => ({
          ...current, targetType: event.target.value as TargetType, targetId: ''
        }))}>
          <option value="role">Роль</option>
          <option value="member">Участник</option>
        </Select>
        <Select value={draft.targetId || ''} onChange={(event) => setDraft((current) => ({
          ...current, targetId: event.target.value ? Number(event.target.value) : ''
        }))}>
          <option value="">{draft.targetType === 'role' ? 'Выберите роль…' : 'Выберите участника…'}</option>
          {draft.targetType === 'role'
            ? server.roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)
            : members.map((member) => <option key={member.user.id} value={member.user.id}>{member.user.display_name || member.user.username}</option>)}
        </Select>
        <div className="override-flag-grid">
          {FLAGS.map((flag) => (
            <div key={`${channel.id}-allow-${flag.value}`}>
              <label>
                <Input type="checkbox" checked={Boolean(draft.allow & flag.value)} disabled={status.type === 'loading'} onChange={() => setDraft((current) => ({ ...current, allow: current.allow ^ flag.value, deny: current.deny & ~flag.value }))} />
                Allow {flag.label}
              </label>
              <label>
                <Input type="checkbox" checked={Boolean(draft.deny & flag.value)} disabled={status.type === 'loading'} onChange={() => setDraft((current) => ({ ...current, deny: current.deny ^ flag.value, allow: current.allow & ~flag.value }))} />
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
