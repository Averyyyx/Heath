import './ServerPreferences.css';
import { Save, RotateCcw, Settings2 } from 'lucide-react';
import { Input, Select } from '../../components/ui';
import type { Server } from '../../types';
import { useServerPreferences } from './useServerPreferences';

type Props = { server: Server; onRefresh: () => Promise<void> };

export function ServerPreferences({ server, onRefresh }: Props) {
  const preferences = useServerPreferences(server, onRefresh);
  const { draft, status, loaded, hasChanges } = preferences;
  const disabled = !loaded || status.type === 'loading';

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
        <label><span>Уведомления по умолчанию</span>
          <Select value={draft.default_notifications} disabled={disabled} onChange={(event) => preferences.updateDraft({ default_notifications: event.target.value as typeof draft.default_notifications })}>
            <option value="all">Все сообщения</option><option value="mentions">Только упоминания</option>
          </Select>
        </label>
        <label><span>Уровень проверки</span>
          <Select value={draft.verification_level} disabled={disabled} onChange={(event) => preferences.updateDraft({ verification_level: event.target.value as typeof draft.verification_level })}>
            <option value="none">Без проверки</option><option value="low">Низкий</option><option value="medium">Средний</option><option value="high">Высокий</option>
          </Select>
        </label>
        <label><span>Системный канал</span>
          <Select value={draft.system_channel_id ?? ''} disabled={disabled} onChange={(event) => preferences.updateDraft({ system_channel_id: event.target.value ? Number(event.target.value) : null })}>
            <option value="">Не выбран</option>
            {server.channels.filter((channel) => channel.type === 'text').map((channel) => <option key={channel.id} value={channel.id}># {channel.name}</option>)}
          </Select>
        </label>
        <label><span>Баннер (URL)</span>
          <Input type="url" value={draft.banner_url} maxLength={512} placeholder="https://…" disabled={disabled} onChange={(event) => preferences.updateDraft({ banner_url: event.target.value })} />
        </label>
      </div>
      <div className="hr-server-preferences-actions">
        <button className="ghost" type="button" disabled={disabled || !hasChanges} onClick={preferences.reset}><RotateCcw size={14} />Сбросить</button>
        <button className="primary" type="button" disabled={disabled || !hasChanges} onClick={() => void preferences.save()}><Save size={14} />Сохранить настройки</button>
      </div>
      {status.message && <p className={`status ${status.type}`}>{status.message}</p>}
    </section>
  );
}
