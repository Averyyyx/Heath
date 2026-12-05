import { Input } from '../../components/ui';
import type { Channel } from '../../types';

type Props = { draft: Channel; disabled: boolean; onChange: (patch: Partial<Channel>) => void };

export function TextChannelSettings({ draft, disabled, onChange }: Props) {
  return (
    <>
      <label><span>Slow mode (сек)</span><Input disabled={disabled} type="number" min={0} max={21600} value={draft.slow_mode_seconds} onChange={(event) => onChange({ slow_mode_seconds: Number(event.target.value) })} /></label>
      <label className="toggle"><Input disabled={disabled} type="checkbox" checked={draft.is_nsfw} onChange={(event) => onChange({ is_nsfw: event.target.checked })} />NSFW</label>
    </>
  );
}
