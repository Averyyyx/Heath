import './ChannelManager.css';
import { Hash } from 'lucide-react';
import type { Server } from '../../types';
import { ChannelCreationForm } from './ChannelCreationForm';
import { ChannelSettingsCard } from './ChannelSettingsCard';
import { useChannelManager } from './useChannelManager';

type Props = { server: Server; onRefresh: () => Promise<void> };

export function ChannelManager({ server, onRefresh }: Props) {
  const manager = useChannelManager(server, onRefresh);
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
            <ChannelSettingsCard key={channel.id} server={server} channel={channel}
              draft={manager.channelDrafts[channel.id] || channel} status={manager.channelStatus}
              onRefresh={onRefresh} onDraftChange={(patch) => manager.updateChannelDraft(channel.id, patch)}
              onDelete={() => void manager.deleteChannel(channel)}
              onReorder={(direction) => void manager.reorderChannel(channel.id, direction)}
              onSave={() => void manager.saveChannel(channel.id)}
              canMoveUp={siblingIndex > 0} canMoveDown={siblingIndex < siblings.length - 1} />
          );
        })}
      </div>
      {manager.channelStatus.message && <p className={`status ${manager.channelStatus.type}`}>{manager.channelStatus.message}</p>}
    </section>
  );
}
