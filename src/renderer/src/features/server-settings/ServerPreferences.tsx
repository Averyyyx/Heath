import { useEffect, useState } from 'react';
import './ServerPreferences.css';
import { Save, RotateCcw, Settings2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { Input, Select } from '../../components/ui';
import type { Server } from '../../types';

type Preferences = {
  default_notifications: 'all' | 'mentions';
  verification_level: 'none' | 'low' | 'medium' | 'high';
  system_channel_id: number | null;
  banner_url: string;
};

type Status = { type: 'idle' | 'loading' | 'success' | 'error'; message?: string };
type Props = { server: Server; onRefresh: () => Promise<void> };

const emptyPreferences: Preferences = {
  default_notifications: 'all',
  verification_level: 'low',
  system_channel_id: null,
  banner_url: ''
};

export function ServerPreferences({ server, onRefresh }: Props) {
  const [draft, setDraft] = useState<Preferences>(emptyPreferences);
  const [savedDraft, setSavedDraft] = useState<Preferences>(emptyPreferences);
  const [status, setStatus] = useState<Status>({ type: 'loading', message: 'Загружаем настройки…' });
  const [loaded, setLoaded] = useState(false);
  const hasChanges = JSON.stringify(draft) !== JSON.stringify(savedDraft);

  useEffect(() => {
    let cancelled = false;
    setLoaded(false);
    setStatus({ type: 'loading', message: 'Загружаем настройки…' });
    apiFetch(`/api/servers/${server.id}/settings`)
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || 'Не удалось загрузить настройки пространства');
        const next: Preferences = {
          default_notifications: payload.settings.default_notifications,
          verification_level: payload.settings.verification_level,
          system_channel_id: payload.settings.system_channel_id ?? null,
          banner_url: payload.settings.banner_url || ''
        };
        if (!cancelled) {
          setDraft(next);
          setSavedDraft(next);
          setLoaded(true);
          setStatus({ type: 'idle' });
        }
      })
      .catch((error) => {
        if (!cancelled) setStatus({ type: 'error', message: (error as Error).message });
      });
    return () => { cancelled = true; };
  }, [server.id]);

  async function save() {
    if (!loaded) return;
    setStatus({ type: 'loading', message: 'Сохраняем настройки…' });
    try {
      const response = await apiFetch(`/api/servers/${server.id}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft)
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось сохранить настройки');
      const next: Preferences = {
        default_notifications: payload.settings.default_notifications,
        verification_level: payload.settings.verification_level,
        system_channel_id: payload.settings.system_channel_id ?? null,
        banner_url: payload.settings.banner_url || ''
      };
      setDraft(next);
      setSavedDraft(next);
      await onRefresh();
      setStatus({ type: 'success', message: 'Настройки пространства сохранены' });
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
    }
  }

  return (
    <section className="manager-card hr-server-preferences">
      <header>
        <Settings2 size={18} />
        <div>
          <h3>Настройки пространства</h3>
          <p className="muted">Уведомления, проверка новых участников и системный канал.</p>
        </div>
      </header>
      <div className="hr-server-preferences-grid">
        <label>
          <span>Уведомления по умолчанию</span>
          <Select value={draft.default_notifications} disabled={!loaded || status.type === 'loading'} onChange={(event) => setDraft((current) => ({ ...current, default_notifications: event.target.value as Preferences['default_notifications'] }))}>
            <option value="all">Все сообщения</option>
            <option value="mentions">Только упоминания</option>
          </Select>
        </label>
        <label>
          <span>Уровень проверки</span>
          <Select value={draft.verification_level} disabled={!loaded || status.type === 'loading'} onChange={(event) => setDraft((current) => ({ ...current, verification_level: event.target.value as Preferences['verification_level'] }))}>
            <option value="none">Без проверки</option>
            <option value="low">Низкий</option>
            <option value="medium">Средний</option>
            <option value="high">Высокий</option>
          </Select>
        </label>
        <label>
          <span>Системный канал</span>
          <Select value={draft.system_channel_id ?? ''} disabled={!loaded || status.type === 'loading'} onChange={(event) => setDraft((current) => ({ ...current, system_channel_id: event.target.value ? Number(event.target.value) : null }))}>
            <option value="">Не выбран</option>
            {server.channels.filter((channel) => channel.type === 'text').map((channel) => <option key={channel.id} value={channel.id}># {channel.name}</option>)}
          </Select>
        </label>
        <label>
          <span>Баннер (URL)</span>
          <Input value={draft.banner_url} maxLength={512} placeholder="https://…" disabled={!loaded || status.type === 'loading'} onChange={(event) => setDraft((current) => ({ ...current, banner_url: event.target.value }))} />
        </label>
      </div>
      <div className="hr-server-preferences-actions">
        <button className="ghost" type="button" disabled={!loaded || !hasChanges || status.type === 'loading'} onClick={() => { setDraft(savedDraft); setStatus({ type: 'idle' }); }}>
          <RotateCcw size={14} />Сбросить
        </button>
        <button className="primary" type="button" disabled={!loaded || !hasChanges || status.type === 'loading'} onClick={() => void save()}>
          <Save size={14} />Сохранить настройки
        </button>
      </div>
      {status.message && <p className={`status ${status.type}`}>{status.message}</p>}
    </section>
  );
}
