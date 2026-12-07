import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { createClientRequestId } from '../../lib/request-id';
import { hasServerPermission, SERVER_PERMISSION } from '../../lib/server-permissions';
import type { Channel, Server } from '../../types';

export type ChannelManagerStatus = { type: 'idle' | 'loading' | 'success' | 'error'; message?: string };
export type NewChannelDraft = {
  name: string;
  type: 'text' | 'voice' | 'category';
  topic: string;
  category_id: number | '';
  slow_mode_seconds: number;
  is_nsfw: boolean;
  bitrate: number;
  user_limit: number;
  soundscape: string;
};

const emptyNewChannel: NewChannelDraft = {
  name: '', type: 'text', topic: '', category_id: '',
  slow_mode_seconds: 0, is_nsfw: false, bitrate: 64000, user_limit: 8, soundscape: ''
};

function sortChannels(channels: Channel[]) {
  return [...channels].sort((a, b) => a.position - b.position || a.id - b.id);
}

export function useChannelManager(server: Server, onRefresh: () => Promise<void>) {
  const [channelDrafts, setChannelDrafts] = useState<Record<number, Channel>>(() =>
    Object.fromEntries(server.channels.map((channel) => [channel.id, { ...channel }]))
  );
  const channelDraftsRef = useRef(channelDrafts);
  const previousServerChannelsRef = useRef<Record<number, Channel>>(
    Object.fromEntries(server.channels.map((channel) => [channel.id, { ...channel }]))
  );
  channelDraftsRef.current = channelDrafts;
  const [channelStatus, setChannelStatus] = useState<ChannelManagerStatus>({ type: 'idle' });
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const [newChannel, setNewChannel] = useState<NewChannelDraft>(emptyNewChannel);
  const createRequestRef = useRef<{ signature: string; id: string } | null>(null);

  useEffect(() => {
    const currentDrafts = channelDraftsRef.current;
    const next: Record<number, Channel> = {};
    server.channels.forEach((channel) => {
      const draft = currentDrafts[channel.id];
      const previous = previousServerChannelsRef.current[channel.id];
      if (!draft || !previous) {
        next[channel.id] = { ...channel };
        return;
      }
      const merged = { ...draft };
      (Object.keys(channel) as (keyof Channel)[]).forEach((key) => {
        if (Object.is(draft[key], previous[key])) Object.assign(merged, { [key]: channel[key] });
      });
      next[channel.id] = merged;
    });
    previousServerChannelsRef.current = Object.fromEntries(server.channels.map((channel) => [channel.id, { ...channel }]));
    setChannelDrafts(next);
    setDeleteConfirmId(null);
  }, [server.channels]);

  function updateChannelDraft(channelId: number, patch: Partial<Channel>) {
    setChannelDrafts((current) => ({
      ...current,
      [channelId]: current[channelId] ? { ...current[channelId], ...patch } : current[channelId]
    }));
  }

  function updateNewChannel(patch: Partial<NewChannelDraft>) {
    setNewChannel((current) => ({ ...current, ...patch }));
  }

  async function createChannel() {
    const name = newChannel.name.trim();
    if (name.length < 3 || name.length > 32) {
      setChannelStatus({ type: 'error', message: 'Название канала должно содержать от 3 до 32 символов.' });
      return;
    }
    setChannelStatus({ type: 'loading', message: 'Создаём канал…' });
    const payload = {
      ...newChannel,
      name,
      category_id: newChannel.type === 'category' ? null : newChannel.category_id || null
    };
    const signature = server.id + ':' + JSON.stringify(payload);
    if (!createRequestRef.current || createRequestRef.current.signature !== signature) {
      createRequestRef.current = { signature, id: createClientRequestId() };
    }
    try {
      const response = await apiFetch(`/api/servers/${server.id}/channels`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, clientRequestId: createRequestRef.current.id })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось создать канал');
      }
      createRequestRef.current = null;
      setNewChannel(emptyNewChannel);
      await onRefresh();
      setChannelStatus({ type: 'success', message: 'Канал создан' });
    } catch (error) {
      setChannelStatus({ type: 'error', message: (error as Error).message });
    }
  }

  function requestDeleteChannel(channelId: number) {
    setDeleteConfirmId(channelId);
  }

  function cancelDeleteChannel() {
    setDeleteConfirmId(null);
  }

  async function deleteChannel(channel: Channel) {
    setChannelStatus({ type: 'loading', message: 'Удаляем канал…' });
    try {
      const response = await apiFetch(`/api/servers/${server.id}/channels/${channel.id}`, { method: 'DELETE' });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось удалить канал');
      }
      setDeleteConfirmId(null);
      await onRefresh();
      setChannelStatus({ type: 'success', message: 'Канал удалён' });
    } catch (error) {
      setChannelStatus({ type: 'error', message: (error as Error).message });
    }
  }

  async function reorderChannel(channelId: number, direction: -1 | 1) {
    const ordered = sortChannels(server.channels);
    const current = ordered.find((channel) => channel.id === channelId);
    if (!current) return;
    const siblings = ordered.filter((channel) => current.type === 'category'
      ? channel.type === 'category'
      : channel.type !== 'category' && (channel.category_id ?? null) === (current.category_id ?? null));
    const index = siblings.findIndex((channel) => channel.id === channelId);
    const target = siblings[index + direction];
    if (!target) return;
    const siblingIds = siblings.map((channel) => channel.id);
    [siblingIds[index], siblingIds[index + direction]] = [siblingIds[index + direction], siblingIds[index]];
    const siblingSet = new Set(siblingIds);
    const channelsById = new Map(ordered.map((channel) => [channel.id, channel]));
    const reorderedSiblings = siblingIds.map((id) => channelsById.get(id)).filter((channel): channel is Channel => Boolean(channel));
    let siblingIndex = 0;
    const nextOrder = ordered.map((channel) => siblingSet.has(channel.id) ? reorderedSiblings[siblingIndex++] : channel);
    setChannelStatus({ type: 'loading', message: 'Меняем порядок каналов…' });
    try {
      const response = await apiFetch(`/api/servers/${server.id}/channels/reorder`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelIds: nextOrder.map((channel) => channel.id) })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось изменить порядок каналов');
      }
      await onRefresh();
      setChannelStatus({ type: 'success', message: 'Порядок каналов обновлён' });
    } catch (error) {
      setChannelStatus({ type: 'error', message: (error as Error).message });
    }
  }

  async function saveChannel(channelId: number) {
    const draft = channelDrafts[channelId];
    if (!draft) return;
    setChannelStatus({ type: 'loading', message: 'Сохраняем канал…' });
    try {
      const response = await apiFetch(`/api/servers/${server.id}/channels/${channelId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: draft.name,
          topic: draft.topic,
          slow_mode_seconds: draft.slow_mode_seconds,
          is_nsfw: draft.is_nsfw,
          bitrate: draft.bitrate,
          user_limit: draft.user_limit,
          soundscape: draft.soundscape,
          category_id: draft.category_id ?? null
        })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось обновить канал');
      }
      await onRefresh();
      setChannelStatus({ type: 'success', message: 'Канал обновлён' });
    } catch (error) {
      setChannelStatus({ type: 'error', message: (error as Error).message });
    }
  }

  return {
    canManage: hasServerPermission(server.current_permissions || 0, SERVER_PERMISSION.MANAGE_CHANNELS),
    channelDrafts,
    channelStatus,
    deleteConfirmId,
    newChannel,
    orderedChannels: sortChannels(server.channels),
    setChannelStatus,
    updateChannelDraft,
    updateNewChannel,
    createChannel,
    deleteChannel,
    requestDeleteChannel,
    cancelDeleteChannel,
    reorderChannel,
    saveChannel
  };
}
