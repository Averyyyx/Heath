import { useState, type Dispatch, type MouseEvent, type SetStateAction } from 'react';
import { apiFetch } from '../../lib/api';
import type { FriendPayload, FriendRecord } from '../../types';

type Status = { type: 'idle' | 'loading' | 'success' | 'error'; message?: string };
type Options = {
  setFriends: Dispatch<SetStateAction<FriendPayload>>;
  setStatus: Dispatch<SetStateAction<Status>>;
  setFriendContextMenu: Dispatch<SetStateAction<{ x: number; y: number; record: FriendRecord } | null>>;
  isDeveloper: boolean;
};

// Действия разработчика над друзьями из контекстного меню: проверка блокировки, значки, бан и разбан.
export function useFriendAdmin({ setFriends, setStatus, setFriendContextMenu, isDeveloper }: Options) {
  const [friendBanStatus, setFriendBanStatus] = useState<{ userId: number; banned: boolean; reason: string; expiresAt: string | null; loading: boolean; error?: string } | null>(null);
  const [friendBadges, setFriendBadges] = useState<{ userId: number; badges: string[]; loading: boolean; error?: string } | null>(null);
  const [banDialogTarget, setBanDialogTarget] = useState<FriendRecord | null>(null);
  const [pendingBadgeChange, setPendingBadgeChange] = useState<{ record: FriendRecord; badge: 'confirmed' | 'partner'; enabled: boolean } | null>(null);
  const [banReason, setBanReason] = useState('');
  const [banExpiresAt, setBanExpiresAt] = useState('');
  const [banActionLoading, setBanActionLoading] = useState(false);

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

  return {
    friendBanStatus, friendBadges, banDialogTarget, setBanDialogTarget, pendingBadgeChange, setPendingBadgeChange,
    banReason, setBanReason, banExpiresAt, setBanExpiresAt, banActionLoading,
    openFriendContextMenu, updateFriendBadge, submitFriendBan, removeFriendBan
  };
}
