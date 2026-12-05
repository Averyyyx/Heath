import { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import type { Server } from '../../types';

export type ServerPreferencesDraft = {
  default_notifications: 'all' | 'mentions';
  verification_level: 'none' | 'low' | 'medium' | 'high';
  system_channel_id: number | null;
  banner_url: string;
};
export type ServerPreferencesStatus = { type: 'idle' | 'loading' | 'success' | 'error'; message?: string };

const emptyPreferences: ServerPreferencesDraft = {
  default_notifications: 'all', verification_level: 'low', system_channel_id: null, banner_url: ''
};

export function useServerPreferences(server: Server, onRefresh: () => Promise<void>) {
  const [draft, setDraft] = useState<ServerPreferencesDraft>(emptyPreferences);
  const [savedDraft, setSavedDraft] = useState<ServerPreferencesDraft>(emptyPreferences);
  const [status, setStatus] = useState<ServerPreferencesStatus>({ type: 'loading', message: 'Загружаем настройки…' });
  const [loaded, setLoaded] = useState(false);
  const hasChanges = JSON.stringify(draft) !== JSON.stringify(savedDraft);

  useEffect(() => {
    let cancelled = false;
    setLoaded(false);
    setStatus({ type: 'loading', message: 'Загружаем настройки…' });
    apiFetch(`/api/servers/${server.id}/settings`)
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || 'Не удалось загрузить настройки пространства');
        const next: ServerPreferencesDraft = {
          default_notifications: payload.settings.default_notifications,
          verification_level: payload.settings.verification_level,
          system_channel_id: payload.settings.system_channel_id ?? null,
          banner_url: payload.settings.banner_url || ''
        };
        if (!cancelled) {
          setDraft(next);
          setSavedDraft(next);
          setLoaded(true);
          setStatus({ type: 'idle' });
        }
      })
      .catch((error) => {
        if (!cancelled) setStatus({ type: 'error', message: (error as Error).message });
      });
    return () => { cancelled = true; };
  }, [server.id]);

  function updateDraft(patch: Partial<ServerPreferencesDraft>) {
    setDraft((current) => ({ ...current, ...patch }));
  }

  function reset() {
    setDraft(savedDraft);
    setStatus({ type: 'idle' });
  }

  async function save() {
    if (!loaded) return;
    setStatus({ type: 'loading', message: 'Сохраняем настройки…' });
    try {
      const response = await apiFetch(`/api/servers/${server.id}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft)
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось сохранить настройки');
      const next: ServerPreferencesDraft = {
        default_notifications: payload.settings.default_notifications,
        verification_level: payload.settings.verification_level,
        system_channel_id: payload.settings.system_channel_id ?? null,
        banner_url: payload.settings.banner_url || ''
      };
      setDraft(next);
      setSavedDraft(next);
      await onRefresh();
      setStatus({ type: 'success', message: 'Настройки пространства сохранены' });
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
    }
  }

  return { draft, status, loaded, hasChanges, updateDraft, reset, save };
}
