import { useEffect, useState } from 'react';
import './ChannelManager.css';
import { Hash } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { Server } from '../../types';
import { ChannelCreationForm } from './ChannelCreationForm';
import { ChannelSettingsCard } from './ChannelSettingsCard';
import { useChannelManager } from './useChannelManager';

type ChannelMemberOption = { user: { id: number; username: string; display_name: string } };
type Props = { server: Server; onRefresh: () => Promise<void>; onDirtyChange?: (dirty: boolean) => void };

export function ChannelManager({ server, onRefresh, onDirtyChange }: Props) {
  const manager = useChannelManager(server, onRefresh);
  const hasDraftChanges = Object.entries(manager.channelDrafts).some(([channelId, draft]) => {
    const saved = server.channels.find((channel) => channel.id === Number(channelId));
    return saved && JSON.stringify(draft) !== JSON.stringify(saved);
  });

  useEffect(() => { onDirtyChange?.(hasDraftChanges); }, [hasDraftChanges, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  const [members, setMembers] = useState<ChannelMemberOption[]>([]);
  const [membersError, setMembersError] = useState('');
  const [membersLoading, setMembersLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setMembersError('');
    setMembers([]);
    setMembersLoading(true);
    apiFetch(`/api/servers/${server.id}/members`)
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || 'Не удалось загрузить участников.');
        if (!cancelled) {
          setMembers(Array.isArray(payload.members) ? payload.members : []);
          setMembersLoading(false);
        }
      })
      .catch((error) => { if (!cancelled) { setMembersError((error as Error).message); setMembersLoading(false); } });
    return () => { cancelled = true; };
  }, [server.id]);

  if (!manager.canManage) return null;
  const categories = server.channels.filter((channel) => channel.type === 'category');

  return (
    <section className="manager-card">
      <header>
        <Hash size={18} />
        <div>
          <h3>Каналы</h3>
          <p className="muted">Управляйте текстовыми, голосовыми каналами и категориями.</p>
        </div>
      </header>
      <ChannelCreationForm draft={manager.newChannel} categories={categories} status={manager.channelStatus}
        onChange={manager.updateNewChannel} onCreate={() => void manager.createChannel()} />
      <div className="channel-grid">
        {manager.orderedChannels.map((channel, _index, ordered) => {
          const siblings = ordered.filter((candidate) => channel.type === 'category'
            ? candidate.type === 'category'
            : candidate.type !== 'category' && (candidate.category_id ?? null) === (channel.category_id ?? null));
          const siblingIndex = siblings.findIndex((candidate) => candidate.id === channel.id);
          return (
            <ChannelSettingsCard key={channel.id} server={server} channel={channel} members={members} membersLoading={membersLoading}
              draft={manager.channelDrafts[channel.id] || channel} status={manager.channelStatus}
              onRefresh={onRefresh} onDraftChange={(patch) => manager.updateChannelDraft(channel.id, patch)}
              onDelete={() => void manager.deleteChannel(channel)}
              deleteConfirm={manager.deleteConfirmId === channel.id}
              onRequestDelete={() => manager.requestDeleteChannel(channel.id)}
              onCancelDelete={manager.cancelDeleteChannel}
              onReorder={(direction) => void manager.reorderChannel(channel.id, direction)}
              onSave={() => void manager.saveChannel(channel.id)}
              canMoveUp={siblingIndex > 0} canMoveDown={siblingIndex < siblings.length - 1} />
          );
        })}
      </div>
      {membersError && <p className="status error">Список участников недоступен: {membersError}</p>}
      {manager.channelStatus.message && <p className={`status ${manager.channelStatus.type}`}>{manager.channelStatus.message}</p>}
    </section>
  );
}
