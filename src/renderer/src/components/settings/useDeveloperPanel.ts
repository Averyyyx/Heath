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
};
type Status = { type: 'idle' | 'loading' | 'success' | 'error'; message?: string };

const pageSize = 25;

export function useDeveloperPanel() {
  const [overview, setOverview] = useState<DeveloperOverview | null>(null);
  const [users, setUsers] = useState<DeveloperUser[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearchValue] = useState('');
  const [offset, setOffset] = useState(0);
  const [status, setStatus] = useState<Status>({ type: 'loading', message: 'Загружаем панель…' });
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    const currentRequest = ++requestId.current;
    setStatus({ type: 'loading', message: 'Обновляем данные…' });
    try {
      const query = new URLSearchParams({ q: search, limit: String(pageSize), offset: String(offset) });
      const [overviewResponse, usersResponse] = await Promise.all([
        apiFetch('/api/admin/overview'),
        apiFetch(`/api/admin/users?${query.toString()}`)
      ]);
      const [overviewPayload, usersPayload] = await Promise.all([
        overviewResponse.json().catch(() => ({})),
        usersResponse.json().catch(() => ({}))
      ]);
      if (currentRequest !== requestId.current) return;
      if (!overviewResponse.ok) throw new Error(overviewPayload.message || 'Не удалось загрузить сводку.');
      if (!usersResponse.ok) throw new Error(usersPayload.message || 'Не удалось загрузить пользователей.');
      setOverview(overviewPayload.overview);
      setUsers(usersPayload.users || []);
      setTotal(Number(usersPayload.total) || 0);
      setStatus({ type: 'success', message: 'Данные обновлены' });
    } catch (error) {
      if (currentRequest !== requestId.current) return;
      setStatus({ type: 'error', message: (error as Error).message });
    }
  }, [search, offset]);

  useEffect(() => { void refresh(); }, [refresh]);

  function setSearch(value: string) {
    setSearchValue(value);
    setOffset(0);
  }

  return {
    overview, users, total, search, offset, pageSize, status,
    setSearch, setOffset, refresh
  };
}
