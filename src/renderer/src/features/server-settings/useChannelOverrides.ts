import { useState } from 'react';
import { apiFetch } from '../../lib/api';
import type { Channel, Server } from '../../types';

export type OverrideStatus = { type: 'idle' | 'loading' | 'success' | 'error'; message?: string };
type Draft = { targetType: 'role' | 'member'; targetId: number | ''; allow: number; deny: number };

export function useChannelOverrides(server: Server, channel: Channel, onRefresh: () => Promise<void>) {
  const [draft, setDraft] = useState<Draft>({ targetType: 'role', targetId: '', allow: 0, deny: 0 });
  const [status, setStatus] = useState<OverrideStatus>({ type: 'idle' });

  function updateTargetType(targetType: Draft['targetType']) {
    setDraft((current) => ({ ...current, targetType, targetId: '' }));
  }

  function updateTargetId(targetId: number | '') {
    setDraft((current) => ({ ...current, targetId }));
  }

  function toggleAllow(flag: number) {
    setDraft((current) => ({ ...current, allow: current.allow ^ flag, deny: current.deny & ~flag }));
  }

  function toggleDeny(flag: number) {
    setDraft((current) => ({ ...current, deny: current.deny ^ flag, allow: current.allow & ~flag }));
  }

  async function saveOverride() {
    if (!draft.targetId) {
      setStatus({ type: 'error', message: 'Выберите роль или участника для override.' });
      return;
    }
    if (draft.allow === 0 && draft.deny === 0) {
      setStatus({ type: 'error', message: 'Выберите хотя бы одно правило Allow или Deny.' });
      return;
    }
    setStatus({ type: 'loading', message: 'Обновляем права…' });
    try {
      const response = await apiFetch(`/api/servers/${server.id}/channels/${channel.id}/permissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetType: draft.targetType, targetId: draft.targetId, allow: draft.allow, deny: draft.deny })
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

  async function removeOverride(targetType: 'role' | 'member', targetId: number) {
    setStatus({ type: 'loading', message: 'Сбрасываем override…' });
    try {
      const response = await apiFetch(`/api/servers/${server.id}/channels/${channel.id}/permissions`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetType, targetId })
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

  return { draft, status, updateTargetType, updateTargetId, toggleAllow, toggleDeny, saveOverride, removeOverride };
}
