import { Hash, Volume2, Save } from 'lucide-react';
import { ChannelBasics } from './ChannelBasics';
import { TextChannelSettings } from './TextChannelSettings';
import { VoiceChannelSettings } from './VoiceChannelSettings';
import { ChannelOverrideEditor } from './ChannelOverrideEditor';
import type { Channel, Server } from '../../types';
import type { ChannelManagerStatus } from './useChannelManager';

type ChannelMemberOption = { user: { id: number; username: string; display_name: string } };
type Props = {
  server: Server;
  members: ChannelMemberOption[];
  membersLoading: boolean;
  channel: Channel;
  draft: Channel;
  status: ChannelManagerStatus;
  onRefresh: () => Promise<void>;
  onDraftChange: (patch: Partial<Channel>) => void;
  onDelete: () => void;
  deleteConfirm: boolean;
  onRequestDelete: () => void;
  onCancelDelete: () => void;
  onReorder: (direction: -1 | 1) => void;
  onSave: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
};

export function ChannelSettingsCard({ server, channel, members, membersLoading, draft, status, onRefresh, onDraftChange, onDelete, deleteConfirm, onRequestDelete, onCancelDelete, onReorder, onSave, canMoveUp, canMoveDown }: Props) {
  const disabled = status.type === 'loading';
  const isText = channel.type === 'text';
  const isVoice = channel.type === 'voice';
  return (
    <article className="channel-card">
      <header>
        {isVoice ? <Volume2 size={16} /> : <Hash size={16} />}
        <div>
          <strong>{channel.type === 'category' ? '▤' : isVoice ? '◖' : '#'} {channel.name}</strong>
          <div className="hr-channel-order-controls">
            <button className="ghost-icon" type="button" aria-label={`Переместить ${channel.name} выше`} disabled={!canMoveUp || disabled} onClick={() => onReorder(-1)}>↑</button>
            <button className="ghost-icon" type="button" aria-label={`Переместить ${channel.name} ниже`} disabled={!canMoveDown || disabled} onClick={() => onReorder(1)}>↓</button>
            {deleteConfirm ? (
              <div className="hr-channel-delete-confirm">
                <span>Удалить без возможности восстановления?</span>
                <button className="ghost danger tiny" type="button" disabled={disabled} onClick={onDelete}>Подтвердить</button>
                <button className="ghost tiny" type="button" disabled={disabled} onClick={onCancelDelete}>Отмена</button>
              </div>
            ) : <button className="ghost danger tiny" type="button" disabled={disabled} onClick={onRequestDelete}>Удалить</button>}
          </div>
          <small>{channel.type}</small>
        </div>
      </header>
      <ChannelBasics channel={channel} draft={draft} server={server} disabled={disabled} onChange={onDraftChange} />
      {isText && <TextChannelSettings draft={draft} disabled={disabled} onChange={onDraftChange} />}
      {isVoice && <VoiceChannelSettings draft={draft} disabled={disabled} onChange={onDraftChange} />}
      {channel.type !== 'category' && <ChannelOverrideEditor server={server} channel={channel} members={members} membersLoading={membersLoading} onRefresh={onRefresh} />}
      <button className="ghost" type="button" disabled={disabled} onClick={onSave}><Save size={14} />Применить</button>
    </article>
  );
}
