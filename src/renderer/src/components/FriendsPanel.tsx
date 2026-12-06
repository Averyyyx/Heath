import { useEffect, useMemo, useState } from 'react';
import type { FormEvent, MouseEvent, ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { motionTransition } from '../lib/motion';
import { Check, Copy, UserPlus, X, MessageCircle, Search, Users } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { getSocket } from '../lib/socket';
import { Avatar } from './Avatar';
import { Checkbox, Input } from './ui';
import { ContextMenu, MenuAction } from './AppChrome';
import type { Conversation, FriendPayload, FriendRecord, User } from '../types';

type FriendsPanelProps = {
  user: User;
  onRefresh?: () => void;
  onOpenConversation?: (friend: Pick<User, 'username'>) => void;
  onCreateGroup?: (conversation: Conversation) => void;
  initialGroupFriendId?: number | null;
  onInitialGroupHandled?: () => void;
};
type Status = { type: 'idle' | 'loading' | 'success' | 'error'; message?: string };
type FriendsView = 'online' | 'all' | 'pending' | 'add' | 'group';
const emptyPayload: FriendPayload = { incoming: [], outgoing: [], friends: [] };

export function FriendsPanel({ user, onRefresh, onOpenConversation, onCreateGroup, initialGroupFriendId, onInitialGroupHandled }: FriendsPanelProps) {
  const [handleQuery, setHandleQuery] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [friends, setFriends] = useState<FriendPayload>(emptyPayload);
  const [status, setStatus] = useState<Status>({ type: 'idle' });
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<FriendsView>('online');
  const [selectedGroupIds, setSelectedGroupIds] = useState<number[]>([]);
  const [groupTitle, setGroupTitle] = useState('');
  const [friendContextMenu, setFriendContextMenu] = useState<{ x: number; y: number; record: FriendRecord } | null>(null);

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
                onContextMenu={(event) => setFriendContextMenu({ x: event.clientX, y: event.clientY, record })}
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
        </ContextMenu>}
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
