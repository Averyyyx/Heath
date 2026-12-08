import { useEffect, useMemo, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import './RoleEditor.css';
import { RoleDisplayTab } from './RoleDisplayTab';
import { RolePermissionsTab } from './RolePermissionsTab';
import { MemberRoleManager } from './MemberRoleManager';
import { roleSwatchStyle } from './role-style';
import type { Server, ServerRole } from '../../types';

type Props = {
  server: Server;
  roleDrafts: Record<number, ServerRole>;
  status: { type: string; message?: string };
  hasPlus: boolean;
  onCreate: () => void;
  onDraftChange: (roleId: number, patch: Partial<ServerRole>) => void;
  onTogglePermission: (roleId: number, flag: number) => void;
  onSave: (roleId: number) => void;
  onDelete: (roleId: number) => void;
};
type Tab = 'display' | 'permissions' | 'members';
const TABS: { id: Tab; label: string }[] = [{ id: 'display', label: 'Отображение' }, { id: 'permissions', label: 'Права доступа' }, { id: 'members', label: 'Участники' }];

export function RoleEditor({ server, roleDrafts, status, hasPlus, onCreate, onDraftChange, onTogglePermission, onSave, onDelete }: Props) {
  const roles = useMemo(() => [...server.roles].sort((a, b) => b.position - a.position), [server.roles]);
  const [selectedId, setSelectedId] = useState<number | null>(roles[0]?.id ?? null);
  const [tab, setTab] = useState<Tab>('display');
  useEffect(() => {
    if (!roles.some((role) => role.id === selectedId)) setSelectedId(roles[0]?.id ?? null);
  }, [roles, selectedId]);
  const role = roles.find((item) => item.id === selectedId) || null;
  const draft = role ? (roleDrafts[role.id] || role) : null;
  const dirty = Boolean(role && draft && (draft.name !== role.name || draft.color !== role.color || draft.gradient_color !== role.gradient_color
    || draft.animation !== role.animation || draft.font_family !== role.font_family || draft.position !== role.position || draft.permissions !== role.permissions));

  return <section className="hr-role-editor">
    <aside className="hr-role-list" aria-label="Роли пространства">
      <header><strong>Роли</strong>
        <button type="button" className="hr-role-add" aria-label="Создать роль" data-tooltip="Создать роль" onClick={onCreate}><Plus size={16} /></button>
      </header>
      <ul>
        {roles.map((item) => <li key={item.id}>
          <button type="button" className={item.id === selectedId ? 'active' : ''} aria-current={item.id === selectedId ? 'true' : undefined} onClick={() => setSelectedId(item.id)}>
            <span className="hr-role-dot" style={roleSwatchStyle(roleDrafts[item.id] || item)} />
            <span className="hr-role-list-name">{(roleDrafts[item.id] || item).name}</span>
            {item.is_default && <small>по умолчанию</small>}
          </button>
        </li>)}
      </ul>
    </aside>
    <div className="hr-role-main">
      {role && draft ? <>
        <header className="hr-role-main-head">
          <h3>Редактировать роль — {draft.name}</h3>
          <div>
            {!role.is_default && <button type="button" className="ghost danger" disabled={role.can_manage === false} onClick={() => onDelete(role.id)}><Trash2 size={14} />Удалить</button>}
            <button type="button" className="hr-role-save" disabled={role.can_manage === false || !dirty} onClick={() => onSave(role.id)}><Save size={14} />Сохранить</button>
          </div>
        </header>
        <nav className="hr-role-tabs" role="tablist">
          {TABS.map((item) => <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}>{item.label}</button>)}
        </nav>
        {tab === 'display' && <RoleDisplayTab role={role} draft={draft} hasPlus={hasPlus} onChange={(patch) => onDraftChange(role.id, patch)} />}
        {tab === 'permissions' && <RolePermissionsTab server={server} role={role} draft={draft} onToggle={(flag) => onTogglePermission(role.id, flag)} />}
        {tab === 'members' && <MemberRoleManager server={server} />}
        {dirty && <p className="hr-role-dirty" role="status">Есть несохранённые изменения</p>}
      </> : <p className="muted">Выберите роль слева или создайте новую.</p>}
      {status.message && <p className={`status ${status.type}`}>{status.message}</p>}
    </div>
  </section>;
}
