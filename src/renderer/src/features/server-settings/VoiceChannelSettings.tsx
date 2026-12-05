import { Input, Select } from '../../components/ui';
import type { Channel } from '../../types';

type Props = { draft: Channel; disabled: boolean; onChange: (patch: Partial<Channel>) => void };

const soundscapeThemes = ['', 'Aurora Pulse', 'Neon Drift', 'Forest Bloom', 'Retro Wave'];

export function VoiceChannelSettings({ draft, disabled, onChange }: Props) {
  return (
    <>
      <label><span>Bitrate</span><Input disabled={disabled} type="number" min={8000} max={384000} value={draft.bitrate} onChange={(event) => onChange({ bitrate: Number(event.target.value) })} /></label>
      <label><span>Лимит пользователей</span><Input disabled={disabled} type="number" min={0} max={99} value={draft.user_limit} onChange={(event) => onChange({ user_limit: Number(event.target.value) })} /></label>
      <label><span>Soundscape</span><Select disabled={disabled} value={draft.soundscape || ''} onChange={(event) => onChange({ soundscape: event.target.value })}>
        {soundscapeThemes.map((theme) => <option key={theme} value={theme}>{theme || 'Выключено'}</option>)}
      </Select></label>
    </>
  );
}
