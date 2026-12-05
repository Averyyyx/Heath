import { Input, Select } from '../../components/ui';
import type { Channel, Server } from '../../types';

type Props = { channel: Channel; draft: Channel; server: Server; disabled: boolean; onChange: (patch: Partial<Channel>) => void };

export function ChannelBasics({ channel, draft, server, disabled, onChange }: Props) {
  return (
    <>
      <label><span>Название</span><Input disabled={disabled} value={draft.name} maxLength={32} onChange={(event) => onChange({ name: event.target.value })} /></label>
      {channel.type !== 'category' && <>
        <label><span>Тема</span><Input disabled={disabled} value={draft.topic || ''} maxLength={240} onChange={(event) => onChange({ topic: event.target.value })} /></label>
        <label><span>Категория</span><Select disabled={disabled} value={draft.category_id ?? ''} onChange={(event) => onChange({ category_id: event.target.value ? Number(event.target.value) : null })}>
          <option value="">Без категории</option>
          {server.channels.filter((item) => item.type === 'category' && item.id !== channel.id).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </Select></label>
      </>}
    </>
  );
}
