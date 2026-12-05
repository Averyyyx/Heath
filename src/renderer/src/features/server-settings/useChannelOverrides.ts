import { useState } from 'react';
import { apiFetch } from '../../lib/api';
import type { Channel, Server } from '../../types';

export type OverrideStatus = { type: 'idle' | 'loading' | 'success' | 'error'; message?: string };
type Draft = { roleId: number | ''; allow: number; deny: number };

export function useChannelOverrides(server: Server, channel: Channel, onRefresh: () => Promise<void>) {
  const [draft, setDraft] = useState<Draft>({ roleId: '', allow: 0, deny: 0 });
  const [status, setStatus] = useState<OverrideStatus>({ type: 'idle' });

  function updateRole(roleId: number | '') {
    setDraft((current) => ({ ...current, roleId }));
  }

  function toggleAllow(flag: number) {
    setDraft((current) => ({ ...current, allow: current.allow ^ flag, deny: current.deny & ~flag }));
  }

  function toggleDeny(flag: number) {
    setDraft((current) => ({ ...current, deny: current.deny ^ flag, allow: current.allow & ~flag }));
  }

  async function saveOverride() {
    if (!draft.roleId) {
      setStatus({ type: 'error', message: 'Выберите роль для override.' });
      return;
    }
    setStatus({ type: 'loading', message: 'Обновляем права…' });
    try {
      const response = await apiFetch(`/api/servers/${server.id}/channels/${channel.id}/permissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetType: 'role', targetId: draft.roleId, allow: draft.allow, deny: draft.deny })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось обновить права');
      }
      await onRefresh();
      setDraft((current) => ({ ...current, allow: 0, deny: 0 }));
      setStatus({ type: 'success', message: 'Права обновлены' });
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
    }
  }

  async function removeOverride(targetId: number) {
    setStatus({ type: 'loading', message: 'Сбрасываем override…' });
    try {
      const response = await apiFetch(`/api/servers/${server.id}/channels/${channel.id}/permissions`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetType: 'role', targetId })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось удалить override');
      }
      await onRefresh();
      setStatus({ type: 'success', message: 'Override удалён' });
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
    }
  }

  return { draft, status, updateRole, toggleAllow, toggleDeny, saveOverride, removeOverride };
}
