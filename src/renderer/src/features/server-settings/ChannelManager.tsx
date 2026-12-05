import { useEffect, useState } from 'react';
import './ChannelManager.css';
import { Hash, Volume2, Save } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { hasServerPermission, SERVER_PERMISSION } from '../../lib/server-permissions';
import { Input, Select } from '../../components/ui';
import { ChannelOverrideEditor } from './ChannelOverrideEditor';
import type { Channel, Server } from '../../types';

type Status = { type: 'idle' | 'loading' | 'success' | 'error'; message?: string };
type MemberOption = { user: { id: number; username: string; display_name: string } };

type Props = {
  server: Server;
  onRefresh: () => Promise<void>;
};

const soundscapeThemes = ['', 'Aurora Pulse', 'Neon Drift', 'Forest Bloom', 'Retro Wave'];

export function ChannelManager({ server, onRefresh }: Props) {
  const serverDetail = server;
  const refreshServers = onRefresh;
  const [channelDrafts, setChannelDrafts] = useState<Record<number, Channel>>({});
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [channelStatus, setChannelStatus] = useState<Status>({ type: 'idle' });
  const [newChannel, setNewChannel] = useState({ name: '', type: 'text' as 'text' | 'voice' | 'category', topic: '', category_id: '' as number | '', slow_mode_seconds: 0, is_nsfw: false, bitrate: 64000, user_limit: 8, soundscape: '' });

  useEffect(() => {
    const nextChannels: Record<number, Channel> = {};
    server.channels.forEach((channel) => (nextChannels[channel.id] = { ...channel }));
    setChannelDrafts(nextChannels);
  }, [server]);

  useEffect(() => {
    let cancelled = false;
    apiFetch(`/api/servers/${server.id}/members`)
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || 'Не удалось загрузить участников.');
        if (!cancelled) setMembers(payload.members || []);
      })
      .catch((error) => {
        if (!cancelled) setChannelStatus({ type: 'error', message: (error as Error).message });
      });
    return () => { cancelled = true; };
  }, [server.id]);

  function updateChannelDraft(channelId: number, patch: Partial<Channel>) {
    setChannelDrafts((prev) => ({
      ...prev,
      [channelId]: prev[channelId] ? { ...prev[channelId], ...patch } : prev[channelId]
    }));
  }

  async function createChannel() {
    if (!serverDetail) return;
    const name = newChannel.name.trim();
    if (name.length < 3 || name.length > 32) {
      setChannelStatus({ type: 'error', message: 'Название канала должно содержать от 3 до 32 символов.' });
      return;
    }
    setChannelStatus({ type: 'loading', message: 'Создаём канал…' });
    try {
      const response = await apiFetch(`/api/servers/${serverDetail.id}/channels`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, type: newChannel.type, topic: newChannel.topic, category_id: newChannel.type === 'category' ? null : newChannel.category_id || null, slow_mode_seconds: newChannel.slow_mode_seconds, is_nsfw: newChannel.is_nsfw, bitrate: newChannel.bitrate, user_limit: newChannel.user_limit, soundscape: newChannel.soundscape })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось создать канал');
      }
      setNewChannel({ name: '', type: 'text', topic: '', category_id: '', slow_mode_seconds: 0, is_nsfw: false, bitrate: 64000, user_limit: 8, soundscape: '' });
      await refreshServers();
      setChannelStatus({ type: 'success', message: 'Канал создан' });
    } catch (error) {
      setChannelStatus({ type: 'error', message: (error as Error).message });
    }
  }

  async function deleteChannel(channel: Channel) {
    if (!serverDetail || !window.confirm(`Удалить ${channel.type === 'category' ? 'категорию' : 'канал'} «${channel.name}»? Это действие нельзя отменить.`)) return;
    setChannelStatus({ type: 'loading', message: 'Удаляем канал…' });
    try {
      const response = await apiFetch(`/api/servers/${serverDetail.id}/channels/${channel.id}`, { method: 'DELETE' });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось удалить канал');
      }
      await refreshServers();
      setChannelStatus({ type: 'success', message: 'Канал удалён' });
    } catch (error) {
      setChannelStatus({ type: 'error', message: (error as Error).message });
    }
  }

  async function reorderChannel(channelId: number, direction: -1 | 1) {
    if (!serverDetail) return;
    const ordered = [...serverDetail.channels].sort((a, b) => a.position - b.position || a.id - b.id);
    const current = ordered.find((channel) => channel.id === channelId);
    if (!current) return;
    const siblings = ordered.filter((channel) => current.type === 'category'
      ? channel.type === 'category'
      : channel.type !== 'category' && (channel.category_id ?? null) === (current.category_id ?? null));
    const currentIndex = siblings.findIndex((channel) => channel.id === channelId);
    const targetIndex = currentIndex + direction;
    if (targetIndex < 0 || targetIndex >= siblings.length) return;
    const target = siblings[targetIndex];
    const currentOrderIndex = ordered.findIndex((channel) => channel.id === current.id);
    const targetOrderIndex = ordered.findIndex((channel) => channel.id === target.id);
    [ordered[currentOrderIndex], ordered[targetOrderIndex]] = [ordered[targetOrderIndex], ordered[currentOrderIndex]];
    setChannelStatus({ type: 'loading', message: 'Меняем порядок каналов…' });
    try {
      const response = await apiFetch(`/api/servers/${serverDetail.id}/channels/reorder`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelIds: ordered.map((channel) => channel.id) })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось изменить порядок каналов');
      }
      await refreshServers();
      setChannelStatus({ type: 'success', message: 'Порядок каналов обновлён' });
    } catch (error) {
      setChannelStatus({ type: 'error', message: (error as Error).message });
    }
  }

  async function saveChannel(channelId: number) {
    if (!serverDetail) return;
    const draft = channelDrafts[channelId];
    if (!draft) return;
    setChannelStatus({ type: 'loading', message: 'Сохраняем канал...' });
    try {
      const response = await apiFetch(`/api/servers/${serverDetail.id}/channels/${channelId}`, {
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
      await refreshServers();
      setChannelStatus({ type: 'success', message: 'Канал обновлён' });
    } catch (error) {
      setChannelStatus({ type: 'error', message: (error as Error).message });
    }
  }

  function renderChannels() {
    if (!serverDetail || !hasServerPermission(serverDetail.current_permissions || 0, SERVER_PERMISSION.MANAGE_CHANNELS)) return null;
    return (
      <section className="manager-card">
        <header>
          <Hash size={18} />
          <div>
            <h3>Каналы</h3>
            <p className="muted">Обновляйте slowmode, NSFW и уникальные Soundscapes.</p>
          </div>
        </header>
        <div className="hr-channel-create-panel">
          <h4>Создать канал или категорию</h4>
          <div className="hr-channel-create-fields">
            <label><span>Название</span><Input disabled={channelStatus.type === 'loading'} value={newChannel.name} maxLength={32} placeholder="например, development" onChange={(event) => setNewChannel((current) => ({ ...current, name: event.target.value }))} /></label>
            <label><span>Тип</span><Select disabled={channelStatus.type === 'loading'} value={newChannel.type} onChange={(event) => setNewChannel((current) => ({ ...current, type: event.target.value as 'text' | 'voice' | 'category', category_id: event.target.value === 'category' ? '' : current.category_id }))}>
              <option value="text">Текстовый</option><option value="voice">Голосовой</option><option value="category">Категория</option>
            </Select></label>
            {newChannel.type !== 'category' && <label><span>Категория</span><Select disabled={channelStatus.type === 'loading'} value={newChannel.category_id} onChange={(event) => setNewChannel((current) => ({ ...current, category_id: event.target.value ? Number(event.target.value) : '' }))}>
              <option value="">Без категории</option>{serverDetail.channels.filter((item) => item.type === 'category').map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </Select></label>}
            {newChannel.type !== 'category' && <label><span>Тема</span><Input disabled={channelStatus.type === 'loading'} value={newChannel.topic} maxLength={240} placeholder="Краткое описание канала" onChange={(event) => setNewChannel((current) => ({ ...current, topic: event.target.value }))} /></label>}
            {newChannel.type === 'text' && <>
              <label><span>Slow mode (сек)</span><Input disabled={channelStatus.type === 'loading'} type="number" min={0} max={21600} value={newChannel.slow_mode_seconds} onChange={(event) => setNewChannel((current) => ({ ...current, slow_mode_seconds: Number(event.target.value) }))} /></label>
              <label className="toggle"><Input disabled={channelStatus.type === 'loading'} type="checkbox" checked={newChannel.is_nsfw} onChange={(event) => setNewChannel((current) => ({ ...current, is_nsfw: event.target.checked }))} />NSFW</label>
            </>}
            {newChannel.type === 'voice' && <>
              <label><span>Bitrate</span><Input disabled={channelStatus.type === 'loading'} type="number" min={8000} max={384000} step={1000} value={newChannel.bitrate} onChange={(event) => setNewChannel((current) => ({ ...current, bitrate: Number(event.target.value) }))} /></label>
              <label><span>Лимит пользователей</span><Input disabled={channelStatus.type === 'loading'} type="number" min={0} max={99} value={newChannel.user_limit} onChange={(event) => setNewChannel((current) => ({ ...current, user_limit: Number(event.target.value) }))} /></label>
              <label><span>Soundscape</span><Select disabled={channelStatus.type === 'loading'} value={newChannel.soundscape} onChange={(event) => setNewChannel((current) => ({ ...current, soundscape: event.target.value }))}>{soundscapeThemes.map((theme) => <option key={theme} value={theme}>{theme || 'Выключено'}</option>)}</Select></label>
            </>}
          </div>
          <button className="primary" type="button" onClick={() => void createChannel()} disabled={channelStatus.type === 'loading'}><Hash size={14} />Создать</button>
        </div>
        <div className="channel-grid">
          {[...serverDetail.channels].sort((a, b) => a.position - b.position || a.id - b.id).map((channel, _index, orderedChannels) => {
            const draft = channelDrafts[channel.id] || channel;
            const isVoice = channel.type === 'voice';
            const isText = channel.type === 'text';
            const siblings = orderedChannels.filter((candidate) => channel.type === 'category'
              ? candidate.type === 'category'
              : candidate.type !== 'category' && (candidate.category_id ?? null) === (channel.category_id ?? null));
            const siblingIndex = siblings.findIndex((candidate) => candidate.id === channel.id);
            return (
              <article key={channel.id} className="channel-card">
                <header>
                  {isVoice ? <Volume2 size={16} /> : <Hash size={16} />}
                  <div>
                    <strong>{channel.type === 'category' ? '▤' : isVoice ? '◖' : '#'} {channel.name}</strong>
                    <div className="hr-channel-order-controls">
                      <button className="ghost-icon" type="button" title="Переместить выше" aria-label={`Переместить ${channel.name} выше`} disabled={siblingIndex === 0 || channelStatus.type === 'loading'} onClick={() => void reorderChannel(channel.id, -1)}>↑</button>
                      <button className="ghost-icon" type="button" title="Переместить ниже" aria-label={`Переместить ${channel.name} ниже`} disabled={siblingIndex === siblings.length - 1 || channelStatus.type === 'loading'} onClick={() => void reorderChannel(channel.id, 1)}>↓</button>
                      <button className="ghost danger tiny" type="button" onClick={() => void deleteChannel(channel)} disabled={channelStatus.type === 'loading'}>Удалить</button>
                    </div>
                    <small>{channel.type}</small>
                  </div>
                </header>
                <label>
                  <span>Название</span>
                  <Input disabled={channelStatus.type === 'loading'} value={draft.name} maxLength={32} onChange={(event) => updateChannelDraft(channel.id, { name: event.target.value })} />
                </label>
                {channel.type !== 'category' && (
                  <label>
                    <span>Тема</span>
                    <Input
                      disabled={channelStatus.type === 'loading'}
                      value={draft.topic || ''}
                      maxLength={240}
                      onChange={(event) => updateChannelDraft(channel.id, { topic: event.target.value })}
                    />
                  </label>
                )}
                {channel.type !== 'category' && (
                  <label>
                    <span>Категория</span>
                    <Select
                      disabled={channelStatus.type === 'loading'}
                      value={draft.category_id ?? ''}
                      onChange={(event) => updateChannelDraft(channel.id, {
                        category_id: event.target.value ? Number(event.target.value) : null
                      })}
                    >
                      <option value="">Без категории</option>
                      {serverDetail.channels.filter((item) => item.type === 'category' && item.id !== channel.id).map((category) => (
                        <option key={category.id} value={category.id}>{category.name}</option>
                      ))}
                    </Select>
                  </label>
                )}
                {isText && (
                  <>
                    <label>
                      <span>Slow mode (сек)</span>
                      <Input
                        disabled={channelStatus.type === 'loading'}
                        type="number"
                        min={0}
                        max={21600}
                        value={draft.slow_mode_seconds}
                        onChange={(event) =>
                          updateChannelDraft(channel.id, { slow_mode_seconds: Number(event.target.value) })
                        }
                      />
                    </label>
                    <label className="toggle">
                      <Input
                        disabled={channelStatus.type === 'loading'}
                        type="checkbox"
                        checked={draft.is_nsfw}
                        onChange={(event) => updateChannelDraft(channel.id, { is_nsfw: event.target.checked })}
                      />
                      NSFW
                    </label>
                  </>
                )}
                {isVoice && (
                  <>
                    <label>
                      <span>Bitrate</span>
                      <Input
                        disabled={channelStatus.type === 'loading'}
                        type="number"
                        min={8000}
                        max={384000}
                        value={draft.bitrate}
                        onChange={(event) => updateChannelDraft(channel.id, { bitrate: Number(event.target.value) })}
                      />
                    </label>
                    <label>
                      <span>Лимит пользователей</span>
                      <Input
                        disabled={channelStatus.type === 'loading'}
                        type="number"
                        min={0}
                        max={99}
                        value={draft.user_limit}
                        onChange={(event) => updateChannelDraft(channel.id, { user_limit: Number(event.target.value) })}
                      />
                    </label>
                  </>
                )}
                {isVoice && (
                  <label>
                    <span>Soundscape</span>
                    <Select
                      disabled={channelStatus.type === 'loading'}
                      value={draft.soundscape || ''}
                      onChange={(event) => updateChannelDraft(channel.id, { soundscape: event.target.value })}
                    >
                      {soundscapeThemes.map((theme) => (
                        <option key={theme} value={theme}>
                          {theme || 'Выключено'}
                        </option>
                      ))}
                    </Select>
                  </label>
                )}
                <button className="ghost" type="button" disabled={channelStatus.type === 'loading'} onClick={() => void saveChannel(channel.id)}>
                  <Save size={14} />
                  Применить
                </button>
                {channel.type !== 'category' && <ChannelOverrideEditor server={serverDetail} channel={channel} members={members} onRefresh={refreshServers} />}
              </article>
            );
          })}
        </div>
        {channelStatus.message && <p className={`status ${channelStatus.type}`}>{channelStatus.message}</p>}
      </section>
    );
  }

  return renderChannels();
}
