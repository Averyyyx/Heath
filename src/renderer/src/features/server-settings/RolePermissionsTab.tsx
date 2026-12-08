import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { Input } from '../../components/ui';
import { hasServerPermission } from '../../lib/server-permissions';
import { PERMISSION_FLAGS } from '../../lib/server-permission-flags';
import { PERMISSION_DESCRIPTIONS } from './role-style';
import type { Server, ServerRole } from '../../types';

type Props = { server: Server; role: ServerRole; draft: ServerRole; onToggle: (flag: number) => void };

export function RolePermissionsTab({ server, role, draft, onToggle }: Props) {
  const [query, setQuery] = useState('');
  const canManage = role.can_manage !== false;
  const flags = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    return normalized ? PERMISSION_FLAGS.filter((flag) => flag.label.toLocaleLowerCase().includes(normalized)) : PERMISSION_FLAGS;
  }, [query]);
  return <div className="hr-role-tab">
    <label className="hr-role-search"><Search size={15} aria-hidden="true" />
      <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Поиск прав" aria-label="Поиск прав доступа" />
    </label>
    <div className="hr-permission-list">
      {flags.map((flag) => {
        const enabled = Boolean(draft.permissions & flag.value);
        const unavailable = !enabled && !hasServerPermission(server.current_permissions || 0, flag.value);
        return <label key={flag.value} className="hr-permission-row">
          <span><strong>{flag.label}</strong><small>{PERMISSION_DESCRIPTIONS[flag.value]}</small></span>
          <Input type="checkbox" checked={enabled} disabled={!canManage || unavailable} aria-label={flag.label} onChange={() => onToggle(flag.value)} />
        </label>;
      })}
      {!flags.length && <p className="muted">Ничего не найдено.</p>}
    </div>
  </div>;
}
