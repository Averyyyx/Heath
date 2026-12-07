import { useEffect, useState } from 'react';
import { Crown, Headphones, MessageCircle, RefreshCw, Search, Server, Users } from 'lucide-react';
import { Button, Input } from '../ui';
import { useDeveloperPanel } from './useDeveloperPanel';
import { DeveloperServerBadges } from './DeveloperServerBadges';
import './DeveloperPanel.css';

export function DeveloperPanel() {
  const panel = useDeveloperPanel();
  const [searchDraft, setSearchDraft] = useState(panel.search);
  const [banReasons, setBanReasons] = useState<Record<number, string>>({});
  const [currentPassword, setCurrentPassword] = useState('');
  const [newDeveloperEmail, setNewDeveloperEmail] = useState('');
  useEffect(() => setSearchDraft(panel.search), [panel.search]);
  const overview = panel.overview;

  return (
    <div className="settings-section hr-developer-panel">
      <header className="settings-section-header">
        <div><p className="eyebrow">HEARTH INTERNAL</p><h2>Панель разработчика</h2><p className="muted">Сводка платформы и список учётных записей.</p></div>
        <Button variant="secondary" disabled={panel.status.type === 'loading'} onClick={() => void panel.refresh()}><RefreshCw size={14} />Обновить</Button>
      </header>
      {panel.developerAccount && <section className="hr-developer-account-control">
        <div><p className="eyebrow">ЗАЩИЩЁННАЯ УЧЁТНАЯ ЗАПИСЬ</p><strong>{panel.developerAccount.display_name || 'Hearth'}</strong>
          <small>@{panel.developerAccount.username} · {panel.developerAccount.email}</small></div>
        <div className="hr-developer-credential-controls">
          <Input type="password" autoComplete="current-password" value={currentPassword} maxLength={256}
            placeholder="Текущий пароль" onChange={(event) => setCurrentPassword(event.target.value)} />
          <Input type="email" autoComplete="email" value={newDeveloperEmail} maxLength={254}
            placeholder="Новый email" onChange={(event) => setNewDeveloperEmail(event.target.value)} />
          <Button variant="secondary" disabled={panel.status.type === 'loading' || !currentPassword.trim() || !newDeveloperEmail.trim()}
            onClick={() => void panel.changeDeveloperEmail(currentPassword, newDeveloperEmail).then((changed) => {
              if (changed) {
                setNewDeveloperEmail('');
                setCurrentPassword('');
              }
            })}>Изменить email</Button>
          <Button variant="secondary" disabled={panel.status.type === 'loading' || !currentPassword.trim()}
            onClick={() => void panel.rotateDeveloperPassword(currentPassword).then((rotated) => {
              if (rotated) setCurrentPassword('');
            })}>Создать новый пароль</Button>
          <small>Для смены email и создания нового пароля требуется текущий пароль.</small>
        </div>
        {panel.generatedPassword && <div className="hr-developer-one-time-password">
          <strong>Новый пароль — сохраните его сейчас</strong>
          <code>{panel.generatedPassword}</code>
          <small>Пароль показан только в этой сессии и не сохраняется в открытом виде.</small>
        </div>}
      </section>}
      {panel.developerPremium && <section className="hr-developer-premium-control">
        <div><strong>Бесплатный Hearth Plus</strong><small>Пробный переключатель подписки для проверки функций. Действует только на аккаунте разработчика.</small></div>
        <span className={panel.developerPremium.active ? 'is-active' : ''}>{panel.developerPremium.active ? 'Активна' : 'Отключена'}</span>
        <Button variant="secondary" disabled={panel.status.type === 'loading'}
          onClick={() => void panel.toggleDeveloperPremium(!panel.developerPremium?.active)}>
          {panel.developerPremium.active ? 'Отключить' : 'Включить'}
        </Button>
      </section>}
      {overview && <div className="hr-developer-stats">
        <article><Users size={18} /><span>Пользователи</span><strong>{overview.total_users.toLocaleString()}</strong></article>
        <article><Server size={18} /><span>Пространства</span><strong>{overview.total_servers.toLocaleString()}</strong></article>
        <article><MessageCircle size={18} /><span>Переписки</span><strong>{overview.total_conversations.toLocaleString()}</strong></article>
        <article><Headphones size={18} /><span>В голосе сейчас</span><strong>{overview.active_voice_sessions.toLocaleString()}</strong></article>
        <article><Crown size={18} /><span>Hearth Plus</span><strong>{overview.active_subscriptions.toLocaleString()}</strong></article>
      </div>}
      <form className="hr-developer-search" onSubmit={(event) => { event.preventDefault(); panel.setSearch(searchDraft.trim()); }}>
        <Input value={searchDraft} maxLength={80} placeholder="Поиск по имени, handle, email или серверу" onChange={(event) => setSearchDraft(event.target.value)} />
        <Button type="submit" variant="primary" disabled={panel.status.type === 'loading'}><Search size={14} />Найти</Button>
      </form>
      <div className="hr-developer-user-list">
        <div className="hr-developer-user-heading"><strong>Учётные записи</strong><span>{panel.total.toLocaleString()} найдено</span></div>
        {panel.users.map((account) => (
          <article key={account.id} className="hr-developer-user">
            <div><strong>{account.display_name || account.username}</strong><small>@{account.username} · ID {account.id}</small>{account.is_banned && <small className="hr-developer-ban-reason">Заблокирован: {account.ban_reason} · {account.ban_expires_at ? `до ${new Date(account.ban_expires_at.replace(' ', 'T') + 'Z').toLocaleString()}` : 'бессрочно'}</small>}</div>
            <div><span>{account.email}</span><small>{account.created_at ? new Date(account.created_at).toLocaleDateString() : 'Дата неизвестна'}</small></div>
            {account.badges.map((badge) => <span key={badge} className="hr-developer-badge">{badge === 'dev' ? 'DEV' : badge === 'confirmed' ? 'ПОДТВЕРЖДЁН' : badge === 'partner' ? 'ПАРТНЁР' : badge}</span>)}
            {account.is_banned
              ? <Button variant="secondary" size="sm" disabled={panel.actionUserId === account.id} onClick={() => void panel.unbanUser(account.id)}>Снять бан</Button>
              : <div className="hr-developer-moderation">
                  <Input value={banReasons[account.id] || ''} maxLength={500} placeholder="Причина блокировки"
                    onChange={(event) => setBanReasons((current) => ({ ...current, [account.id]: event.target.value }))} />
                  <Button variant="secondary" size="sm" disabled={panel.actionUserId === account.id || !(banReasons[account.id] || '').trim()}
                    onClick={() => void panel.banUser(account.id, banReasons[account.id] || '')}>Заблокировать</Button>
                </div>}
          </article>
        ))}
        {!panel.users.length && panel.status.type !== 'loading' && <p className="muted">Пользователи не найдены.</p>}
      </div>
      <section className="hr-developer-server-list">
        <div className="hr-developer-user-heading">
          <strong>Серверы</strong>
          <span>{panel.serverTotal.toLocaleString()} найдено</span>
        </div>
        {panel.servers.map((server) => (
          <article key={server.id} className="hr-developer-server">
            <div className="hr-developer-server-name">
              <strong><Server size={15} />{server.name}</strong>
              {server.description && <small>{server.description}</small>}
            </div>
            <div><small>Владелец</small><span>{server.owner_display_name || server.owner_username} · @{server.owner_username}</span></div>
            <div><small>Участники</small><strong>{server.member_count.toLocaleString()}</strong></div>
            <time>{server.created_at ? new Date(server.created_at).toLocaleDateString() : 'Дата неизвестна'}</time>
          </article>
        ))}
        {!panel.servers.length && panel.status.type !== 'loading' && <p className="muted">Серверы не найдены.</p>}
      </section>
      <DeveloperServerBadges />
      <section className="hr-developer-audit">
        <div className="hr-developer-user-heading"><strong>Последние действия</strong><span>Журнал действий</span></div>
        {panel.audit.map((entry) => <article key={entry.id}>
          <strong>{entry.action === 'server.badge.grant' ? 'Значок сервера выдан' : entry.action === 'server.badge.revoke' ? 'Значок сервера снят' : entry.action === 'user.ban' ? 'Блокировка' : entry.action === 'user.unban' ? 'Разблокировка' : entry.action === 'user.badge.grant' ? 'Выдача значка' : entry.action === 'user.badge.revoke' ? 'Снятие значка' : entry.action === 'developer.password.rotate' ? 'Смена пароля разработчика' : entry.action === 'developer.email.change' ? 'Смена email разработчика' : entry.action}</strong>
          <span>{entry.actor_username} → {entry.target_username || `ID ${entry.target_user_id ?? '—'}`}</span>
          {entry.reason && <small>{entry.reason}</small>}
          <time>{new Date(entry.created_at).toLocaleString()}</time>
        </article>)}
        {!panel.audit.length && <p className="muted small">Пока нет действий модерации.</p>}
      </section>
      <div className="hr-developer-pagination">
        <Button variant="secondary" size="sm" disabled={panel.offset === 0 || panel.status.type === 'loading'} onClick={() => panel.setOffset(Math.max(0, panel.offset - panel.pageSize))}>Назад</Button>
        <span>Страница {Math.floor(panel.offset / panel.pageSize) + 1} из {Math.max(1, Math.ceil(Math.max(panel.total, panel.serverTotal) / panel.pageSize))}</span>
        <Button variant="secondary" size="sm" disabled={panel.offset + panel.pageSize >= Math.max(panel.total, panel.serverTotal) || panel.status.type === 'loading'} onClick={() => panel.setOffset(panel.offset + panel.pageSize)}>Дальше</Button>
      </div>
      {panel.status.message && <p className={`status ${panel.status.type}`}>{panel.status.message}</p>}

    </div>
  );
}
