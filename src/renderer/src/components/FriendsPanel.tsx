import { useEffect, useMemo, useState } from 'react';
import type { FormEvent, MouseEvent, ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { motionTransition } from '../lib/motion';
import { Ban, Check, Copy, MessageCircle, Search, ShieldCheck, Unlock, UserPlus, Users, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { getSocket } from '../lib/socket';
import { Avatar } from './Avatar';
import { Button, Checkbox, Input, Modal } from './ui';
import { ContextMenu, MenuAction } from './AppChrome';
import type { Conversation, FriendPayload, FriendRecord, User } from '../types';

type FriendsPanelProps = {
  user: User;
  onRefresh?: () => void;
  onOpenConversation?: (friend: Pick<User, 'username'>) => void;
  onCreateGroup?: (conversation: Conversation) => void;
  initialGroupFriendId?: number | null;
  onInitialGroupHandled?: () => void;
  onOpenDeveloperPanel?: () => void;
};
type Status = { type: 'idle' | 'loading' | 'success' | 'error'; message?: string };
type FriendsView = 'online' | 'all' | 'pending' | 'add' | 'group';
const emptyPayload: FriendPayload = { incoming: [], outgoing: [], friends: [] };

export function FriendsPanel({ user, onRefresh, onOpenConversation, onCreateGroup, initialGroupFriendId, onInitialGroupHandled, onOpenDeveloperPanel }: FriendsPanelProps) {
  const [handleQuery, setHandleQuery] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [friends, setFriends] = useState<FriendPayload>(emptyPayload);
  const [status, setStatus] = useState<Status>({ type: 'idle' });
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<FriendsView>('online');
  const [selectedGroupIds, setSelectedGroupIds] = useState<number[]>([]);
  const [groupTitle, setGroupTitle] = useState('');
  const [friendContextMenu, setFriendContextMenu] = useState<{ x: number; y: number; record: FriendRecord } | null>(null);
  const [friendBanStatus, setFriendBanStatus] = useState<{ userId: number; banned: boolean; reason: string; expiresAt: string | null; loading: boolean; error?: string } | null>(null);
  const [friendBadges, setFriendBadges] = useState<{ userId: number; badges: string[]; loading: boolean; error?: string } | null>(null);
  const [banDialogTarget, setBanDialogTarget] = useState<FriendRecord | null>(null);
  const [pendingBadgeChange, setPendingBadgeChange] = useState<{ record: FriendRecord; badge: 'confirmed' | 'partner'; enabled: boolean } | null>(null);
  const [banReason, setBanReason] = useState('');
  const [banExpiresAt, setBanExpiresAt] = useState('');
  const [banActionLoading, setBanActionLoading] = useState(false);
  const isDeveloper = user.badges?.includes('dev') === true;

  async function openFriendContextMenu(event: MouseEvent<HTMLElement>, record: FriendRecord) {
    setFriendContextMenu({ x: event.clientX, y: event.clientY, record });
    setFriendBanStatus(null);
    setFriendBadges(null);
    if (!isDeveloper) return;
    const targetId = record.user.id;
    if (!record.user.badges?.includes('dev')) {
      setFriendBanStatus({ userId: targetId, banned: false, reason: '', expiresAt: null, loading: true });
    }
    setFriendBadges({ userId: targetId, badges: [], loading: true });
    const badgeRequest = apiFetch(`/api/admin/users/${targetId}/badges`)
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || 'Не удалось получить значки пользователя.');
        setFriendBadges({ userId: targetId, badges: payload.badges || [], loading: false });
      })
      .catch((error) => setFriendBadges({ userId: targetId, badges: [], loading: false, error: (error as Error).message }));
    const banRequest = record.user.badges?.includes('dev') ? Promise.resolve() : apiFetch(`/api/admin/users/${targetId}/ban`)
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || 'Не удалось получить состояние блокировки.');
        setFriendBanStatus({ userId: targetId, banned: Boolean(payload.banned), reason: payload.reason || '', expiresAt: payload.expires_at || null, loading: false });
      })
      .catch((error) => setFriendBanStatus({ userId: targetId, banned: false, reason: '', expiresAt: null, loading: false, error: (error as Error).message }));
    await Promise.all([badgeRequest, banRequest]);
  }

  async function updateFriendBadge(record: FriendRecord, badge: 'confirmed' | 'partner', enabled: boolean) {
    try {
      const response = await apiFetch(`/api/admin/users/${record.user.id}/badges`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ badge, enabled })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось изменить значок пользователя.');
      const badges = payload.badges || [];
      setFriendBadges({ userId: record.user.id, badges, loading: false });
      setFriends((current) => ({
        ...current,
        incoming: current.incoming.map((item) => item.user.id === record.user.id ? { ...item, user: { ...item.user, badges } } : item),
        outgoing: current.outgoing.map((item) => item.user.id === record.user.id ? { ...item, user: { ...item.user, badges } } : item),
        friends: current.friends.map((item) => item.user.id === record.user.id ? { ...item, user: { ...item.user, badges } } : item)
      }));
      setStatus({ type: 'success', message: enabled ? 'Значок выдан.' : 'Значок снят.' });
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
    }
  }

  async function submitFriendBan() {
    if (!banDialogTarget || !banReason.trim() || banActionLoading) return;
    setBanActionLoading(true);
    try {
      const response = await apiFetch(`/api/admin/users/${banDialogTarget.user.id}/ban`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: banReason.trim(), expiresAt: banExpiresAt ? new Date(banExpiresAt).toISOString() : null })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось заблокировать пользователя.');
      setFriendBanStatus({ userId: banDialogTarget.user.id, banned: true, reason: payload.reason || banReason.trim(), expiresAt: payload.expires_at || null, loading: false });
      setBanDialogTarget(null);
      setBanReason('');
      setBanExpiresAt('');
      setStatus({ type: 'success', message: payload.expires_at ? `Блокировка действует до ${new Date(payload.expires_at.replace(' ', 'T') + 'Z').toLocaleString()}.` : 'Пользователь заблокирован бессрочно.' });
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
    } finally {
      setBanActionLoading(false);
    }
  }

  async function removeFriendBan(record: FriendRecord) {
    if (banActionLoading) return;
    setBanActionLoading(true);
    try {
      const response = await apiFetch(`/api/admin/users/${record.user.id}/ban`, { method: 'DELETE' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось снять блокировку.');
      setFriendBanStatus({ userId: record.user.id, banned: false, reason: '', expiresAt: null, loading: false });
      setStatus({ type: 'success', message: 'Блокировка пользователя снята.' });
      setFriendContextMenu(null);
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
    } finally {
      setBanActionLoading(false);
    }
  }

  useEffect(() => {
    void refreshFriends();
    const socket = getSocket();
    const onUserUpdate = ({ user: updated }: { user: User }) => {
      setFriends((current) => ({
        incoming: current.incoming.map((item) => item.user.id === updated.id ? { ...item, user: updated } : item),
        outgoing: current.outgoing.map((item) => item.user.id === updated.id ? { ...item, user: updated } : item),
        friends: current.friends.map((item) => item.user.id === updated.id ? { ...item, user: updated } : item)
      }));
    };
    socket.on('user:update', onUserUpdate);
    return () => { socket.off('user:update', onUserUpdate); };
  }, []);

  async function refreshFriends() {
    setLoading(true);
    try {
      const response = await apiFetch('/api/friends');
      if (!response.ok) throw new Error('Не удалось загрузить список друзей.');
      setFriends(await response.json());
      onRefresh?.();
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
    } finally { setLoading(false); }
  }

  async function handleAddFriend(event: FormEvent) {
    event.preventDefault();
    if (!handleQuery.trim()) return;
    setStatus({ type: 'loading', message: 'Отправляем запрос…' });
    try {
      const response = await apiFetch('/api/friends/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: handleQuery.trim().replace(/^@/, '') })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось отправить запрос.');
      }
      setHandleQuery('');
      setStatus({ type: 'success', message: 'Запрос отправлен.' });
      await refreshFriends();
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
    }
  }

  async function handleRespond(requestId: number, action: 'accept' | 'decline') {
    try {
      const response = await apiFetch('/api/friends/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId, action })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось обновить запрос.');
      }
      await refreshFriends();
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
    }
  }

  function startGroupCreate(preselectedId?: number) {
    setSelectedGroupIds(preselectedId ? [preselectedId] : []);
    setGroupTitle('');
    setStatus({ type: 'idle' });
    setView('group');
  }

  useEffect(() => {
    if (initialGroupFriendId === undefined || initialGroupFriendId === null) return;
    setSelectedGroupIds([initialGroupFriendId]);
    setGroupTitle('');
    setStatus({ type: 'idle' });
    setView('group');
    onInitialGroupHandled?.();
  }, [initialGroupFriendId, onInitialGroupHandled]);

  async function handleCreateGroup(event: FormEvent) {
    event.preventDefault();
    if (selectedGroupIds.length < 2) {
      setStatus({ type: 'error', message: 'Выберите хотя бы двух друзей.' });
      return;
    }
    setStatus({ type: 'loading', message: 'Создаём группу…' });
    try {
      const response = await apiFetch('/api/conversations/group', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userIds: selectedGroupIds, title: groupTitle.trim() })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось создать группу.');
      onCreateGroup?.(payload.conversation as Conversation);
      setStatus({ type: 'success', message: 'Групповая беседа создана.' });
      setView('all');
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
    }
  }

  const onlineFriends = useMemo(
    () => friends.friends.filter((record) => ['online', 'idle', 'dnd'].includes(record.user.status)),
    [friends.friends]
  );
  const shownFriends = (view === 'online' ? onlineFriends : friends.friends).filter((record) => {
    const name = (record.user.display_name || record.user.username).toLocaleLowerCase('ru-RU');
    return name.includes(searchQuery.trim().toLocaleLowerCase('ru-RU')) || record.user.username.toLowerCase().includes(searchQuery.trim().toLowerCase());
  });
  const [copied, setCopied] = useState(false);
  const emptyTitle = view === 'online' ? 'Сейчас никого нет в сети' : 'Здесь пока пусто';
  const emptyText = view === 'online'
    ? 'Когда друзья появятся в сети, они будут показаны здесь.'
    : 'Добавьте знакомых по логину, чтобы начать общаться.';

  async function copyHandle() {
    try {
      await navigator.clipboard.writeText('@' + user.username);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch (error) {
      console.warn('Clipboard is not available:', error);
    }
  }

  return (
    <div className="friends-panel hr-friends-page">
      <header className="hr-friends-header">
        <div className="hr-friends-heading">
          <h1>Друзья</h1>
          <button type="button" className="hr-friends-handle" onClick={() => void copyHandle()} aria-label="Скопировать свой логин">
            <span>@{user.username}</span>
            {copied ? <Check size={13} /> : <Copy size={13} />}
            <small>{copied ? 'Скопировано' : 'Ваш логин'}</small>
          </button>
        </div>
        <button type="button" className="primary hr-friends-add" onClick={() => { setView('add'); setStatus({ type: 'idle' }); }}>
          <UserPlus size={16} />Добавить друга
        </button>
      </header>

      <nav className="hr-friends-tabs" aria-label="Разделы друзей">
        <button type="button" className={view === 'online' ? 'active' : ''} onClick={() => setView('online')}>В сети <span>{onlineFriends.length}</span></button>
        <button type="button" className={view === 'all' ? 'active' : ''} onClick={() => setView('all')}>Все <span>{friends.friends.length}</span></button>
        <button type="button" className={view === 'pending' ? 'active' : ''} onClick={() => setView('pending')}>
          Запросы {friends.incoming.length > 0 && <b>{friends.incoming.length}</b>}
        </button>
      </nav>

      <main className="hr-friends-main">
        {(view === 'online' || view === 'all') && (
          <div className="hr-friends-search">
            <Search size={16} />
            <Input value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Найти среди друзей" aria-label="Поиск друзей" />
          </div>
        )}

        {status.message && <p className={`status ${status.type}`}>{status.message}</p>}

        <AnimatePresence mode="wait">
          {view === 'group' ? (
            <motion.section key="group" className="hr-friends-group-card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={motionTransition('fast', 'out')}>
              <div>
                <h2>Новая групповая беседа</h2>
                <p>Выберите от двух до девяти друзей. Участники смогут общаться в одной общей беседе.</p>
              </div>
              <form onSubmit={handleCreateGroup}>
                <label className="hr-friends-group-title">
                  Название группы <span>необязательно</span>
                  <Input value={groupTitle} onChange={(event) => setGroupTitle(event.target.value)} placeholder="Например, Команда" maxLength={64} />
                </label>
                <div className="hr-friends-group-picker">
                  {friends.friends.map((record) => (
                    <label key={record.user.id} className="hr-friends-group-option">
                      <Checkbox checked={selectedGroupIds.includes(record.user.id)}
                        onChange={(event) => setSelectedGroupIds((current) => event.target.checked
                          ? [...current, record.user.id]
                          : current.filter((id) => id !== record.user.id))} />
                      <Avatar user={record.user} size={34} showStatus />
                      <span><strong>{record.user.display_name || record.user.username}</strong><small>@{record.user.username}</small></span>
                    </label>
                  ))}
                </div>
                <div className="hr-friends-group-footer">
                  <span>{selectedGroupIds.length} из 9 выбрано</span>
                  <button type="submit" className="primary" disabled={selectedGroupIds.length < 2 || selectedGroupIds.length > 9 || status.type === 'loading'}>Создать группу</button>
                </div>
              </form>
              <button type="button" className="hr-friends-back" onClick={() => setView('all')}>Назад к друзьям</button>
            </motion.section>
          ) : view === 'add' ? (
            <motion.section key="add" className="hr-friends-add-card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={motionTransition('fast', 'out')}>
              <h2>Добавить друга</h2>
              <p>Введите точный логин человека. Запрос появится у него в разделе «Запросы».</p>
              <form className="hr-friends-add-form" onSubmit={handleAddFriend}>
                <label htmlFor="friend-handle">Логин пользователя</label>
                <div>
                  <Input id="friend-handle" value={handleQuery} onChange={(event) => setHandleQuery(event.target.value)}
                    placeholder="@username" required maxLength={25} autoFocus />
                  <button type="submit" className="primary" disabled={status.type === 'loading'}>Отправить запрос</button>
                </div>
              </form>
              <button type="button" className="hr-friends-back" onClick={() => setView('online')}>Назад к списку</button>
            </motion.section>
          ) : view === 'pending' ? (
            <motion.section key="pending" className="hr-friends-list" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={motionTransition('fast', 'out')}>
              <h2 className="hr-friends-group">Входящие <b>{friends.incoming.length}</b></h2>
              {friends.incoming.length === 0 && <p className="hr-friends-note">Нет входящих запросов. Новые появятся здесь.</p>}
              {friends.incoming.map((record) => <FriendRow key={record.id} record={record} actions={<>
                <button type="button" className="friend-accept" onClick={() => void handleRespond(record.id, 'accept')} data-tooltip="Принять" aria-label="Принять запрос"><Check size={16} /></button>
                <button type="button" className="friend-decline" onClick={() => void handleRespond(record.id, 'decline')} data-tooltip="Отклонить" aria-label="Отклонить запрос"><X size={16} /></button>
              </>} />)}
              <h2 className="hr-friends-group">Отправленные <b>{friends.outgoing.length}</b></h2>
              {friends.outgoing.length === 0 && <p className="hr-friends-note">Нет отправленных запросов.</p>}
              {friends.outgoing.map((record) => <FriendRow key={record.id} record={record} meta="Ждёт ответа" />)}
            </motion.section>
          ) : (
            <motion.section key={view} className="hr-friends-list" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={motionTransition('fast', 'out')}>
              {loading && <p className="hr-friends-note">Загружаем список…</p>}
              {!loading && shownFriends.length === 0 && (
                <div className="hr-friends-empty">
                  <Users size={26} />
                  <strong>{emptyTitle}</strong>
                  <span>{emptyText}</span>
                  {view === 'all' && <button type="button" className="primary" onClick={() => setView('add')}>Добавить друга</button>}
                </div>
              )}
              {shownFriends.map((record) => <FriendRow key={record.id} record={record}
                onContextMenu={(event) => void openFriendContextMenu(event, record)}
                actions={<button type="button" className="friend-message" data-tooltip="Написать" aria-label="Написать сообщение"
                  onClick={() => onOpenConversation?.({ username: record.user.username })}><MessageCircle size={17} /></button>} />)}
            </motion.section>
          )}
        </AnimatePresence>
        {friendContextMenu && <ContextMenu x={friendContextMenu.x} y={friendContextMenu.y} onClose={() => setFriendContextMenu(null)}>
          <MenuAction icon={<Users size={15} />} label="Создать группу с другом" onClick={() => {
            startGroupCreate(friendContextMenu.record.user.id);
            setFriendContextMenu(null);
          }} />
          <MenuAction icon={<MessageCircle size={15} />} label="Написать сообщение" onClick={() => {
            onOpenConversation?.({ username: friendContextMenu.record.user.username });
            setFriendContextMenu(null);
          }} />
          {isDeveloper && <>
            <div className="hr-context-menu-divider" />
            <MenuAction icon={<ShieldCheck size={15} />} label="Панель разработчика" onClick={() => {
              onOpenDeveloperPanel?.();
              setFriendContextMenu(null);
            }} />
            <div className="hr-developer-context-badges" aria-label="Значки аккаунта">
              {friendBadges?.userId === friendContextMenu.record.user.id && friendBadges.loading
                ? <span className="hr-developer-context-note">Загружаем значки…</span>
                : friendBadges?.userId === friendContextMenu.record.user.id && friendBadges.error
                  ? <span className="hr-developer-context-note">Не удалось загрузить значки: {friendBadges.error}</span>
                  : <>
                      <label><Checkbox aria-label="Подтверждённый аккаунт" checked={Boolean(friendBadges && friendBadges.userId === friendContextMenu.record.user.id && friendBadges.badges.includes('confirmed'))}
                        onChange={(event) => setPendingBadgeChange({ record: friendContextMenu.record, badge: 'confirmed', enabled: event.target.checked })} />Подтверждённый</label>
                      <label><Checkbox aria-label="Партнёр Hearth" checked={Boolean(friendBadges && friendBadges.userId === friendContextMenu.record.user.id && friendBadges.badges.includes('partner'))}
                        onChange={(event) => setPendingBadgeChange({ record: friendContextMenu.record, badge: 'partner', enabled: event.target.checked })} />Партнёр Hearth</label>
                    </>}
            </div>
            {friendContextMenu.record.user.badges?.includes('dev') ? (
              <span className="hr-developer-context-note">Защищённая учётная запись</span>
            ) : friendBanStatus?.userId === friendContextMenu.record.user.id && friendBanStatus.loading ? (
              <span className="hr-developer-context-note">Проверяем блокировку…</span>
            ) : friendBanStatus?.userId === friendContextMenu.record.user.id && friendBanStatus.error ? (
              <span className="hr-developer-context-note">Не удалось проверить блокировку: {friendBanStatus.error}</span>
            ) : friendBanStatus?.userId === friendContextMenu.record.user.id && friendBanStatus.banned ? (
              <>
                <span className="hr-developer-context-note">Заблокирован: {friendBanStatus.reason} · {friendBanStatus.expiresAt ? `до ${new Date(friendBanStatus.expiresAt.replace(' ', 'T') + 'Z').toLocaleString()}` : 'бессрочно'}</span>
                <MenuAction icon={<Unlock size={15} />} label="Снять блокировку" onClick={() => void removeFriendBan(friendContextMenu.record)} />
              </>
            ) : (
              <MenuAction icon={<Ban size={15} />} label="Заблокировать пользователя" onClick={() => {
                setBanDialogTarget(friendContextMenu.record);
                setBanReason('');
                setBanExpiresAt('');
                setFriendContextMenu(null);
              }} />
            )}
          </>}
        </ContextMenu>}
      {pendingBadgeChange && <Modal title="Подтверждение изменения значка" onClose={() => setPendingBadgeChange(null)}
        footer={<>
          <Button variant="secondary" onClick={() => setPendingBadgeChange(null)}>Отмена</Button>
          <Button variant="primary" onClick={() => {
            const change = pendingBadgeChange;
            setPendingBadgeChange(null);
            void updateFriendBadge(change.record, change.badge, change.enabled);
          }}>Подтвердить</Button>
        </>}>
        <p>{pendingBadgeChange.enabled ? 'Выдать' : 'Снять'} значок «{pendingBadgeChange.badge === 'confirmed' ? 'Подтверждённый аккаунт' : 'Партнёр Hearth'}» для @{pendingBadgeChange.record.user.username}?</p>
        <p>Изменение будет записано в журнал действий разработчика.</p>
      </Modal>}
      {banDialogTarget && <Modal title="Блокировка пользователя" onClose={() => {
        if (!banActionLoading) setBanDialogTarget(null);
      }} footer={<>
        <Button variant="secondary" disabled={banActionLoading} onClick={() => setBanDialogTarget(null)}>Отмена</Button>
        <Button variant="danger" disabled={banActionLoading || !banReason.trim()} onClick={() => void submitFriendBan()}>
          {banActionLoading ? 'Блокируем…' : 'Заблокировать'}
        </Button>
      </>}>
        <p>Пользователь @{banDialogTarget.user.username} будет отключён от активных сессий и голосовых комнат. Его сообщения сохранятся.</p>
        <label className="hr-developer-context-reason">Причина блокировки
          <Input autoFocus maxLength={500} value={banReason} onChange={(event) => setBanReason(event.target.value)} placeholder="Опишите причину" />
        </label>
        <label className="hr-developer-context-reason">Срок блокировки
          <Input type="datetime-local" value={banExpiresAt} onChange={(event) => setBanExpiresAt(event.target.value)} />
          <small>Оставьте пустым для бессрочной блокировки</small>
        </label>
      </Modal>}
      </main>
    </div>
  );
}

function FriendRow({ record, actions, meta, onContextMenu }: { record: FriendRecord; actions?: ReactNode; meta?: string; onContextMenu?: (event: MouseEvent<HTMLElement>) => void }) {
  const name = record.user.display_name || record.user.username;
  const statusText = meta || record.user.custom_status || (record.user.status === 'online' ? 'В сети' : record.user.status === 'idle' ? 'Неактивен' : record.user.status === 'dnd' ? 'Не беспокоить' : 'Не в сети');
  return (
    <motion.article className={`hr-friend-row ${record.user.status}`} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={motionTransition('fast', 'out')} layout
      title={onContextMenu ? 'Щёлкните правой кнопкой, чтобы создать группу' : undefined}
      onContextMenu={onContextMenu ? (event) => { event.preventDefault(); onContextMenu(event); } : undefined}>
      <Avatar user={record.user} size={40} showStatus />
      <div className="hr-friend-identity"><strong>{name}</strong><small>@{record.user.username} · {statusText}</small></div>
      {actions && <div className="hr-friend-actions">{actions}</div>}
    </motion.article>
  );
}
