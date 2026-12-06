import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../lib/api';

export type DeveloperOverview = {
  total_users: number;
  total_servers: number;
  total_conversations: number;
  active_voice_sessions: number;
  active_subscriptions: number;
};
export type DeveloperServer = {
  id: number;
  name: string;
  description: string;
  created_at: string;
  owner_id: number;
  owner_username: string;
  owner_display_name: string;
  member_count: number;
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
  ban_expires_at: string | null;
};
type DeveloperAccount = { email: string; username: string; display_name: string };
type DeveloperPremiumState = { enabled: boolean; active: boolean };
type AuditEntry = { id: number; action: string; target_user_id: number | null; reason: string; created_at: string; actor_username: string; target_username: string | null };
type Status = { type: 'idle' | 'loading' | 'success' | 'error'; message?: string };

const pageSize = 25;

export function useDeveloperPanel() {
  const [overview, setOverview] = useState<DeveloperOverview | null>(null);
  const [users, setUsers] = useState<DeveloperUser[]>([]);
  const [total, setTotal] = useState(0);
  const [servers, setServers] = useState<DeveloperServer[]>([]);
  const [serverTotal, setServerTotal] = useState(0);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [developerPremium, setDeveloperPremium] = useState<DeveloperPremiumState | null>(null);
  const [developerAccount, setDeveloperAccount] = useState<DeveloperAccount | null>(null);
  const [generatedPassword, setGeneratedPassword] = useState('');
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
      const [overviewResponse, usersResponse, serversResponse, auditResponse, developerPremiumResponse, developerAccountResponse] = await Promise.all([
        apiFetch('/api/admin/overview'),
        apiFetch(`/api/admin/users?${query.toString()}`),
        apiFetch(`/api/admin/servers?${query.toString()}`),
        apiFetch('/api/admin/audit?limit=8&offset=0'),
        apiFetch('/api/admin/developer-premium'),
        apiFetch('/api/admin/developer-account')
      ]);
      const [overviewPayload, usersPayload, serversPayload, auditPayload, developerPremiumPayload, developerAccountPayload] = await Promise.all([
        overviewResponse.json().catch(() => ({})),
        usersResponse.json().catch(() => ({})),
        serversResponse.json().catch(() => ({})),
        auditResponse.json().catch(() => ({})),
        developerPremiumResponse.json().catch(() => ({})),
        developerAccountResponse.json().catch(() => ({}))
      ]);
      if (currentRequest !== requestId.current) return;
      if (!overviewResponse.ok) throw new Error(overviewPayload.message || 'Не удалось загрузить сводку.');
      if (!usersResponse.ok) throw new Error(usersPayload.message || 'Не удалось загрузить пользователей.');
      if (!serversResponse.ok) throw new Error(serversPayload.message || 'Не удалось загрузить серверы.');
      if (!auditResponse.ok) throw new Error(auditPayload.message || 'Не удалось загрузить журнал действий.');
      if (!developerPremiumResponse.ok) throw new Error(developerPremiumPayload.message || 'Не удалось загрузить статус Hearth Plus разработчика.');
      if (!developerAccountResponse.ok) throw new Error(developerAccountPayload.message || 'Не удалось загрузить учётную запись разработчика.');
      setOverview(overviewPayload.overview);
      setUsers(usersPayload.users || []);
      setTotal(Number(usersPayload.total) || 0);
      setServers(serversPayload.servers || []);
      setServerTotal(Number(serversPayload.total) || 0);
      setAudit(auditPayload.entries || []);
      setDeveloperPremium(developerPremiumPayload);
      setDeveloperAccount(developerAccountPayload);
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

  async function rotateDeveloperPassword(currentPassword: string): Promise<boolean> {
    setGeneratedPassword('');
    setStatus({ type: 'loading', message: 'Создаём новый пароль…' });
    try {
      const response = await apiFetch('/api/admin/developer-account/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось создать новый пароль.');
      setGeneratedPassword(payload.password || '');
      setStatus({ type: 'success', message: 'Новый пароль создан. Сохраните его сейчас: повторно показать его нельзя.' });
      return true;
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
      return false;
    }
  }

  async function changeDeveloperEmail(currentPassword: string, email: string): Promise<boolean> {
    setStatus({ type: 'loading', message: 'Изменяем email…' });
    try {
      const response = await apiFetch('/api/admin/developer-account/email', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, email })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось изменить email разработчика.');
      setDeveloperAccount((account) => account ? { ...account, email: payload.email } : account);
      setGeneratedPassword('');
      setStatus({ type: 'success', message: 'Email защищённой учётной записи изменён.' });
      return true;
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
      return false;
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
    overview, users, total, servers, serverTotal, audit, developerPremium, developerAccount, generatedPassword, search, offset, pageSize, status, actionUserId,
    setSearch, setOffset, refresh, banUser, unbanUser, toggleDeveloperPremium, rotateDeveloperPassword, changeDeveloperEmail
  };
}
