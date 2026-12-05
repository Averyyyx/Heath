import { Hash } from 'lucide-react';
import { Input, Select } from '../../components/ui';
import type { Channel } from '../../types';
import type { ChannelManagerStatus, NewChannelDraft } from './useChannelManager';

type Props = {
  draft: NewChannelDraft;
  categories: Channel[];
  status: ChannelManagerStatus;
  onChange: (patch: Partial<NewChannelDraft>) => void;
  onCreate: () => void;
};

export function ChannelCreationForm({ draft, categories, status, onChange, onCreate }: Props) {
  const disabled = status.type === 'loading';
  return (
    <div className="hr-channel-create-panel">
      <h4>Создать канал или категорию</h4>
      <div className="hr-channel-create-fields">
        <label><span>Название</span><Input disabled={disabled} value={draft.name} maxLength={32} placeholder="например, development" onChange={(event) => onChange({ name: event.target.value })} /></label>
        <label><span>Тип</span><Select disabled={disabled} value={draft.type} onChange={(event) => onChange({ type: event.target.value as NewChannelDraft['type'], category_id: event.target.value === 'category' ? '' : draft.category_id })}>
          <option value="text">Текстовый</option><option value="voice">Голосовой</option><option value="category">Категория</option>
        </Select></label>
        {draft.type !== 'category' && <>
          <label><span>Категория</span><Select disabled={disabled} value={draft.category_id} onChange={(event) => onChange({ category_id: event.target.value ? Number(event.target.value) : '' })}>
            <option value="">Без категории</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </Select></label>
          <label><span>Тема</span><Input disabled={disabled} value={draft.topic} maxLength={240} placeholder="Краткое описание канала" onChange={(event) => onChange({ topic: event.target.value })} /></label>
        </>}
        {draft.type === 'text' && <>
          <label><span>Slow mode (сек)</span><Input disabled={disabled} type="number" min={0} max={21600} value={draft.slow_mode_seconds} onChange={(event) => onChange({ slow_mode_seconds: Number(event.target.value) })} /></label>
          <label className="toggle"><Input disabled={disabled} type="checkbox" checked={draft.is_nsfw} onChange={(event) => onChange({ is_nsfw: event.target.checked })} />NSFW</label>
        </>}
        {draft.type === 'voice' && <>
          <label><span>Bitrate</span><Input disabled={disabled} type="number" min={8000} max={384000} step={1000} value={draft.bitrate} onChange={(event) => onChange({ bitrate: Number(event.target.value) })} /></label>
          <label><span>Лимит пользователей</span><Input disabled={disabled} type="number" min={0} max={99} value={draft.user_limit} onChange={(event) => onChange({ user_limit: Number(event.target.value) })} /></label>
          <label><span>Soundscape</span><Select disabled={disabled} value={draft.soundscape} onChange={(event) => onChange({ soundscape: event.target.value })}>
            {['', 'Aurora Pulse', 'Neon Drift', 'Forest Bloom', 'Retro Wave'].map((theme) => <option key={theme} value={theme}>{theme || 'Выключено'}</option>)}
          </Select></label>
        </>}
      </div>
      <button className="primary" type="button" onClick={onCreate} disabled={disabled}><Hash size={14} />Создать</button>
    </div>
  );
}
