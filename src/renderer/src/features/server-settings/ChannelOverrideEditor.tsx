import { Input, Select } from '../../components/ui';
import type { Channel, Server } from '../../types';
import { useChannelOverrides } from './useChannelOverrides';

type ChannelMemberOption = { user: { id: number; username: string; display_name: string } };
type Props = { server: Server; channel: Channel; members: ChannelMemberOption[]; membersLoading: boolean; onRefresh: () => Promise<void> };
const flags = [
  { label: 'Просмотр', value: 1 << 4 },
  { label: 'Сообщения', value: 1 << 5 },
  { label: 'Вход в голос', value: 1 << 7 },
  { label: 'Говорить', value: 1 << 8 },
  { label: 'Трансляция', value: 1 << 9 },
  { label: 'Приоритетный голос', value: 1 << 10 },
  { label: 'Управление сообщениями', value: 1 << 6 }
];

export function ChannelOverrideEditor({ server, channel, members, membersLoading, onRefresh }: Props) {
  const editor = useChannelOverrides(server, channel, onRefresh);
  const overrides = channel.overrides || [];
  const disabled = editor.status.type === 'loading';

  return (
    <div className="override-section">
      <strong>Переопределения для ролей и участников</strong>
      {!overrides.length && <p className="muted small">Пока нет индивидуальных прав.</p>}
      {overrides.map((override) => {
        const role = override.target_type === 'role' ? server.roles.find((item) => item.id === override.target_id) : null;
        const member = override.target_type === 'member' ? members.find((item) => item.user.id === override.target_id) : null;
        const targetName = role?.name || member?.user.display_name || member?.user.username || `ID ${override.target_id}`;
        const allow = flags.filter((flag) => override.allow & flag.value).map((flag) => flag.label);
        const deny = flags.filter((flag) => override.deny & flag.value).map((flag) => flag.label);
        return (
          <div key={`${channel.id}-${override.target_type}-${override.target_id}`} className="override-row">
            <div>
              <strong>{override.target_type === 'role' ? 'Роль' : 'Участник'}: {targetName}</strong>
              <small>Разрешено: {allow.length ? allow.join(', ') : '—'} · Запрещено: {deny.length ? deny.join(', ') : '—'}</small>
            </div>
            <button className="ghost-icon" type="button" disabled={disabled} onClick={() => void editor.removeOverride(override.target_type, override.target_id)}>✕</button>
          </div>
        );
      })}
      <div className="override-form">
        <Select value={editor.draft.targetType} disabled={disabled} onChange={(event) => editor.updateTargetType(event.target.value as 'role' | 'member')}>
          <option value="role">Роль</option><option value="member">Участник</option>
        </Select>
        <Select value={editor.draft.targetId || ''} disabled={disabled || (editor.draft.targetType === 'member' && membersLoading)} onChange={(event) => editor.updateTargetId(event.target.value ? Number(event.target.value) : '')}>
          <option value="">{editor.draft.targetType === 'member' && membersLoading ? 'Загружаем участников…' : 'Выберите цель…'}</option>
          {editor.draft.targetType === 'role'
            ? server.roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)
            : members.map((member) => <option key={member.user.id} value={member.user.id}>{member.user.display_name || member.user.username}</option>)}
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
