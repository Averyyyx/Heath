import { Input, Select } from '../../components/ui';
import type { Channel, Server } from '../../types';
import { useChannelOverrides } from './useChannelOverrides';

type Props = { server: Server; channel: Channel; onRefresh: () => Promise<void> };
const flags = [
  { label: 'Просмотр', value: 1 << 4 },
  { label: 'Сообщения', value: 1 << 5 },
  { label: 'Вход в голос', value: 1 << 7 },
  { label: 'Говорить', value: 1 << 8 }
];

export function ChannelOverrideEditor({ server, channel, onRefresh }: Props) {
  const editor = useChannelOverrides(server, channel, onRefresh);
  const overrides = (channel.overrides || []).filter((item) => item.target_type === 'role');
  const disabled = editor.status.type === 'loading';

  return (
    <div className="override-section">
      <strong>Переопределения</strong>
      {!overrides.length && <p className="muted small">Пока нет кастомных прав.</p>}
      {overrides.map((override) => {
        const role = server.roles.find((item) => item.id === override.target_id);
        const allow = flags.filter((flag) => override.allow & flag.value).map((flag) => flag.label);
        const deny = flags.filter((flag) => override.deny & flag.value).map((flag) => flag.label);
        return (
          <div key={`${channel.id}-${override.target_id}`} className="override-row">
            <div>
              <strong>{role?.name || `Роль ${override.target_id}`}</strong>
              <small>Разрешено: {allow.length ? allow.join(', ') : '—'} · Запрещено: {deny.length ? deny.join(', ') : '—'}</small>
            </div>
            <button className="ghost-icon" type="button" disabled={disabled} onClick={() => void editor.removeOverride(override.target_id)}>✕</button>
          </div>
        );
      })}
      <div className="override-form">
        <Select value={editor.draft.roleId || ''} disabled={disabled} onChange={(event) => editor.updateRole(event.target.value ? Number(event.target.value) : '')}>
          <option value="">Роль…</option>
          {server.roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
        </Select>
        <div className="override-flag-grid">
          {flags.map((flag) => (
            <div key={`${channel.id}-${flag.value}`}>
              <label><Input type="checkbox" disabled={disabled} checked={Boolean(editor.draft.allow & flag.value)} onChange={() => editor.toggleAllow(flag.value)} />Разрешить: {flag.label}</label>
              <label><Input type="checkbox" disabled={disabled} checked={Boolean(editor.draft.deny & flag.value)} onChange={() => editor.toggleDeny(flag.value)} />Запретить: {flag.label}</label>
            </div>
          ))}
        </div>
        <button className="ghost tiny" type="button" disabled={disabled} onClick={() => void editor.saveOverride()}>Сохранить override</button>
      </div>
      {editor.status.message && <p className={`status ${editor.status.type}`}>{editor.status.message}</p>}
    </div>
  );
}
