import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../lib/api';

export type DeveloperOverview = {
  total_users: number;
  total_servers: number;
  total_conversations: number;
  active_voice_sessions: number;
  active_subscriptions: number;
};
export type DeveloperUser = {
  id: number;
  username: string;
  display_name: string;
  email: string;
  created_at: string;
  badges: string[];
  is_banned: boolean;
  ban_reason: string;
};
type DeveloperPremiumState = { enabled: boolean; active: boolean };
type AuditEntry = { id: number; action: string; target_user_id: number | null; reason: string; created_at: string; actor_username: string; target_username: string | null };
type Status = { type: 'idle' | 'loading' | 'success' | 'error'; message?: string };

const pageSize = 25;

export function useDeveloperPanel() {
  const [overview, setOverview] = useState<DeveloperOverview | null>(null);
  const [users, setUsers] = useState<DeveloperUser[]>([]);
  const [total, setTotal] = useState(0);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [developerPremium, setDeveloperPremium] = useState<DeveloperPremiumState | null>(null);
  const [actionUserId, setActionUserId] = useState<number | null>(null);
  const [search, setSearchValue] = useState('');
  const [offset, setOffset] = useState(0);
  const [status, setStatus] = useState<Status>({ type: 'loading', message: 'Загружаем панель…' });
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    const currentRequest = ++requestId.current;
    setStatus({ type: 'loading', message: 'Обновляем данные…' });
    try {
      const query = new URLSearchParams({ q: search, limit: String(pageSize), offset: String(offset) });
      const [overviewResponse, usersResponse, auditResponse, developerPremiumResponse] = await Promise.all([
        apiFetch('/api/admin/overview'),
        apiFetch(`/api/admin/users?${query.toString()}`),
        apiFetch('/api/admin/audit?limit=8&offset=0'),
        apiFetch('/api/admin/developer-premium')
      ]);
      const [overviewPayload, usersPayload, auditPayload, developerPremiumPayload] = await Promise.all([
        overviewResponse.json().catch(() => ({})),
        usersResponse.json().catch(() => ({})),
        auditResponse.json().catch(() => ({})),
        developerPremiumResponse.json().catch(() => ({}))
      ]);
      if (currentRequest !== requestId.current) return;
      if (!overviewResponse.ok) throw new Error(overviewPayload.message || 'Не удалось загрузить сводку.');
      if (!usersResponse.ok) throw new Error(usersPayload.message || 'Не удалось загрузить пользователей.');
      if (!auditResponse.ok) throw new Error(auditPayload.message || 'Не удалось загрузить журнал действий.');
      if (!developerPremiumResponse.ok) throw new Error(developerPremiumPayload.message || 'Не удалось загрузить статус Hearth Plus разработчика.');
      setOverview(overviewPayload.overview);
      setUsers(usersPayload.users || []);
      setTotal(Number(usersPayload.total) || 0);
      setAudit(auditPayload.entries || []);
      setDeveloperPremium(developerPremiumPayload);
      setStatus({ type: 'success', message: 'Данные обновлены' });
    } catch (error) {
      if (currentRequest !== requestId.current) return;
      setStatus({ type: 'error', message: (error as Error).message });
    }
  }, [search, offset]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function banUser(userId: number, reason: string) {
    setActionUserId(userId);
    try {
      const response = await apiFetch(`/api/admin/users/${userId}/ban`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось заблокировать пользователя.');
      await refresh();
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
    } finally {
      setActionUserId(null);
    }
  }

  async function unbanUser(userId: number) {
    setActionUserId(userId);
    try {
      const response = await apiFetch(`/api/admin/users/${userId}/ban`, { method: 'DELETE' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось снять блокировку.');
      await refresh();
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
    } finally {
      setActionUserId(null);
    }
  }

  async function toggleDeveloperPremium(active: boolean) {
    try {
      const response = await apiFetch('/api/admin/developer-premium', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось изменить Hearth Plus.');
      setDeveloperPremium(payload);
      await refresh();
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
    }
  }

  function setSearch(value: string) {
    setSearchValue(value);
    setOffset(0);
  }

  return {
    overview, users, total, audit, developerPremium, search, offset, pageSize, status, actionUserId,
    setSearch, setOffset, refresh, banUser, unbanUser, toggleDeveloperPremium
  };
}
