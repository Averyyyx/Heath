import { useEffect, useState } from 'react';
import { Crown, Headphones, MessageCircle, RefreshCw, Search, Server, Users } from 'lucide-react';
import { Button, Input } from '../ui';
import { useDeveloperPanel } from './useDeveloperPanel';
import './DeveloperPanel.css';

export function DeveloperPanel() {
  const panel = useDeveloperPanel();
  const [searchDraft, setSearchDraft] = useState(panel.search);
  useEffect(() => setSearchDraft(panel.search), [panel.search]);
  const overview = panel.overview;

  return (
    <div className="settings-section hr-developer-panel">
      <header className="settings-section-header">
        <div><p className="eyebrow">HEARTH INTERNAL</p><h2>Панель разработчика</h2><p className="muted">Сводка платформы и список учётных записей.</p></div>
        <Button variant="secondary" disabled={panel.status.type === 'loading'} onClick={() => void panel.refresh()}><RefreshCw size={14} />Обновить</Button>
      </header>
      {overview && <div className="hr-developer-stats">
        <article><Users size={18} /><span>Пользователи</span><strong>{overview.total_users.toLocaleString()}</strong></article>
        <article><Server size={18} /><span>Пространства</span><strong>{overview.total_servers.toLocaleString()}</strong></article>
        <article><MessageCircle size={18} /><span>Переписки</span><strong>{overview.total_conversations.toLocaleString()}</strong></article>
        <article><Headphones size={18} /><span>В голосе сейчас</span><strong>{overview.active_voice_sessions.toLocaleString()}</strong></article>
        <article><Crown size={18} /><span>Hearth Plus</span><strong>{overview.active_subscriptions.toLocaleString()}</strong></article>
      </div>}
      <form className="hr-developer-search" onSubmit={(event) => { event.preventDefault(); panel.setSearch(searchDraft.trim()); }}>
        <Input value={searchDraft} maxLength={80} placeholder="Поиск по имени, handle или email" onChange={(event) => setSearchDraft(event.target.value)} />
        <Button type="submit" variant="primary" disabled={panel.status.type === 'loading'}><Search size={14} />Найти</Button>
      </form>
      <div className="hr-developer-user-list">
        <div className="hr-developer-user-heading"><strong>Учётные записи</strong><span>{panel.total.toLocaleString()} найдено</span></div>
        {panel.users.map((account) => (
          <article key={account.id} className="hr-developer-user">
            <div><strong>{account.display_name || account.username}</strong><small>@{account.username} · ID {account.id}</small></div>
            <div><span>{account.email}</span><small>{account.created_at ? new Date(account.created_at).toLocaleDateString() : 'Дата неизвестна'}</small></div>
            {account.badges.includes('dev') && <span className="hr-developer-badge">DEV</span>}
          </article>
        ))}
        {!panel.users.length && panel.status.type !== 'loading' && <p className="muted">Пользователи не найдены.</p>}
      </div>
      <div className="hr-developer-pagination">
        <Button variant="secondary" size="sm" disabled={panel.offset === 0 || panel.status.type === 'loading'} onClick={() => panel.setOffset(Math.max(0, panel.offset - panel.pageSize))}>Назад</Button>
        <span>Страница {Math.floor(panel.offset / panel.pageSize) + 1} из {Math.max(1, Math.ceil(panel.total / panel.pageSize))}</span>
        <Button variant="secondary" size="sm" disabled={panel.offset + panel.pageSize >= panel.total || panel.status.type === 'loading'} onClick={() => panel.setOffset(panel.offset + panel.pageSize)}>Дальше</Button>
      </div>
      {panel.status.message && <p className={`status ${panel.status.type}`}>{panel.status.message}</p>}
      <p className="muted small">Панель пока работает в режиме просмотра. Действия над аккаунтами появятся после отдельной модели модерации и журнала аудита.</p>
    </div>
  );
}
