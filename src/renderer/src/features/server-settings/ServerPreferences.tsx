import './ServerPreferences.css';
import { useEffect, useState } from 'react';
import { Copy, Save, RotateCcw, Settings2, ShieldBan, Trash2, UserRoundPlus } from 'lucide-react';
import { Input, Select } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import type { Server } from '../../types';
import { useServerPreferences } from './useServerPreferences';
import { askConfirm } from '../dialogs/dialogs';

type Props = { server: Server; onRefresh: () => Promise<void>; onDirtyChange?: (dirty: boolean) => void };
type Invite = { id: number; created_at: string; expires_at: string; max_uses: number; uses: number };
type Ban = { user_id: number; username: string; display_name: string | null; avatar_url?: string | null; reason: string; created_at: string };

function ServerAccessManagement({ server }: { server: Server }) {
  const [invites, setInvites] = useState<Invite[]>([]);
  const [bans, setBans] = useState<Ban[]>([]);
  const [expiresInHours, setExpiresInHours] = useState(168);
  const [maxUses, setMaxUses] = useState(0);
  const [newToken, setNewToken] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [inviteResponse, banResponse] = await Promise.all([
        apiFetch(`/api/servers/${server.id}/invites`),
        apiFetch(`/api/servers/${server.id}/bans`)
      ]);
      const [invitePayload, banPayload] = await Promise.all([
        inviteResponse.json().catch(() => ({})),
        banResponse.json().catch(() => ({}))
      ]);
      if (!inviteResponse.ok) throw new Error(invitePayload.message || 'Не удалось загрузить приглашения');
      if (!banResponse.ok) throw new Error(banPayload.message || 'Не удалось загрузить блокировки');
      setInvites(invitePayload.invites || []);
      setBans(banPayload.bans || []);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [server.id]);

  async function createInvite() {
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await apiFetch(`/api/servers/${server.id}/invites`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresInHours, maxUses })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось создать приглашение');
      setNewToken(payload.invite.token);
      setNotice('Приглашение создано. Скопируйте ссылку сейчас — позже её нельзя будет восстановить.');
      await load();
    } catch (cause) {
      setError((cause as Error).message);
    } finally { setBusy(false); }
  }

  async function revokeInvite(inviteId: number) {
    if (!(await askConfirm('Отозвать это приглашение? Ссылка перестанет работать.', { confirmLabel: 'Отозвать', danger: true }))) return;
    setBusy(true); setError('');
    try {
      const response = await apiFetch(`/api/servers/${server.id}/invites/${inviteId}`, { method: 'DELETE' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось отозвать приглашение');
      setInvites((current) => current.filter((invite) => invite.id !== inviteId));
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  async function unbanMember(member: Ban) {
    if (!(await askConfirm(`Снять блокировку с @${member.username}?`, { confirmLabel: 'Снять блокировку' }))) return;
    setBusy(true); setError('');
    try {
      const response = await apiFetch(`/api/servers/${server.id}/bans/${member.user_id}`, { method: 'DELETE' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось снять блокировку');
      setBans((current) => current.filter((ban) => ban.user_id !== member.user_id));
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(`hearth://invite/${newToken}`);
      setNotice('Ссылка-приглашение скопирована.');
    } catch {
      setError('Не удалось скопировать автоматически. Выделите ссылку и скопируйте её вручную.');
    }
  }

  return (
    <section className="manager-card hr-server-access">
      <header><UserRoundPlus size={18} /><div><h3>Приглашения и блокировки</h3><p className="muted">Управляйте доступом к пространству.</p></div></header>
      <div className="hr-server-access-create">
        <label><span>Срок действия</span><Select value={String(expiresInHours)} disabled={busy} onChange={(event) => setExpiresInHours(Number(event.target.value))}>
          <option value="24">24 часа</option><option value="168">7 дней</option><option value="720">30 дней</option>
        </Select></label>
        <label><span>Максимум использований</span><Input type="number" min={0} max={1000} value={maxUses} disabled={busy} onChange={(event) => setMaxUses(Math.max(0, Math.min(1000, Number(event.target.value) || 0)))} /></label>
        <button className="primary" type="button" disabled={busy} onClick={() => void createInvite()}>Создать приглашение</button>
      </div>
      {newToken && <div className="hr-new-invite"><div><strong>Ссылка-приглашение</strong><code>{`hearth://invite/${newToken}`}</code></div><button className="ghost" type="button" onClick={() => void copyInvite()}><Copy size={14} />Копировать</button></div>}
      <div className="hr-access-list-block"><h4>Активные приглашения</h4>
        {loading ? <p className="muted">Загружаем…</p> : invites.length ? invites.map((invite) => <div className="hr-access-row" key={invite.id}>
          <div><strong>{invite.max_uses ? `${invite.uses} / ${invite.max_uses} использований` : `${invite.uses} использований · без лимита`}</strong><small>Истекает: {new Date(invite.expires_at).toLocaleString('ru-RU')}</small></div>
          <button className="danger" type="button" disabled={busy} onClick={() => void revokeInvite(invite.id)}><Trash2 size={14} />Отозвать</button>
        </div>) : <p className="muted">Активных приглашений пока нет.</p>}
      </div>
      <div className="hr-access-list-block"><h4><ShieldBan size={15} /> Заблокированные участники</h4>
        {loading ? <p className="muted">Загружаем…</p> : bans.length ? bans.map((ban) => <div className="hr-access-row" key={ban.user_id}>
          <div><strong>{ban.display_name || ban.username} <small>@{ban.username}</small></strong><small>{ban.reason || 'Причина не указана'} · {new Date(ban.created_at).toLocaleDateString('ru-RU')}</small></div>
          <button className="ghost" type="button" disabled={busy} onClick={() => void unbanMember(ban)}>Снять блокировку</button>
        </div>) : <p className="muted">Заблокированных участников нет.</p>}
      </div>
      {error && <p className="status error">{error}</p>}
      {notice && <p className="status success">{notice}</p>}
    </section>
  );
}

export function ServerPreferences({ server, onRefresh, onDirtyChange }: Props) {
  const preferences = useServerPreferences(server, onRefresh);
  const { draft, status, loaded, hasChanges } = preferences;
  const disabled = !loaded || status.type === 'loading';

  useEffect(() => { onDirtyChange?.(hasChanges); }, [hasChanges, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  return (
    <>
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
      <ServerAccessManagement server={server} />
    </>
  );
}
