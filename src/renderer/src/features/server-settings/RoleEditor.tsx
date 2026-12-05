import { Layers, Save, Trash2, X } from 'lucide-react';
import { Input } from '../../components/ui';
import { hasServerPermission, SERVER_PERMISSION } from '../../lib/server-permissions';
import { PERMISSION_FLAGS } from '../../lib/server-permission-flags';
import type { Server, ServerRole } from '../../types';

type Props = {
  server: Server;
  roleDrafts: Record<number, ServerRole>;
  status: { type: string; message?: string };
  onCreate: () => void;
  onDraftChange: (roleId: number, patch: Partial<ServerRole>) => void;
  onTogglePermission: (roleId: number, flag: number) => void;
  onSave: (roleId: number) => void;
  onDelete: (roleId: number) => void;
  onClose: () => void;
};

export function RoleEditor({ server, roleDrafts, status, onCreate, onDraftChange, onTogglePermission, onSave, onDelete, onClose }: Props) {
  const canGrantAdmin = hasServerPermission(server.current_permissions || 0, SERVER_PERMISSION.ADMIN);
  return (
    <section className="manager-card">
      <header>
        <Layers size={18} />
        <div><h3>Роли и разрешения</h3><p className="muted">Определите иерархию и доступ.</p></div>
        <button className="ghost" type="button" onClick={onCreate}>+ Создать роль</button>
        <button className="ghost-icon" type="button" aria-label="Закрыть редактор ролей" onClick={onClose}><X size={16} /></button>
      </header>
      <div className="role-grid">
        {server.roles.map((role) => {
          const draft = roleDrafts[role.id] || role;
          const canManageRole = role.can_manage !== false;
          return <article key={role.id} className="role-card" style={{ borderColor: draft.color }}>
            <div className="role-header">
              <Input value={draft.name} disabled={!canManageRole} onChange={(event) => onDraftChange(role.id, { name: event.target.value })} />
              <Input type="color" value={draft.color} disabled={!canManageRole} onChange={(event) => onDraftChange(role.id, { color: event.target.value })} />
              <label className="role-position-field">Позиция<Input type="number" value={draft.position} disabled={!canManageRole} onChange={(event) => onDraftChange(role.id, { position: Number(event.target.value) })} /></label>
            </div>
            <div className="permissions-grid">
              {PERMISSION_FLAGS.map((flag) => <label key={`${role.id}-${flag.value}`}>
                <Input type="checkbox" checked={Boolean(draft.permissions & flag.value)}
                  disabled={!canManageRole || (!Boolean(draft.permissions & flag.value) && !hasServerPermission(server.current_permissions || 0, flag.value))}
                  onChange={() => onTogglePermission(role.id, flag.value)} />
                {flag.label}
              </label>)}
            </div>
            <div className="role-actions">
              <button className="ghost" type="button" disabled={!canManageRole} onClick={() => onSave(role.id)}><Save size={14} />Сохранить</button>
              {!role.is_default && <button className="ghost danger" type="button" disabled={!canManageRole} onClick={() => onDelete(role.id)}><Trash2 size={14} />Удалить</button>}
            </div>
          </article>;
        })}
      </div>
      {status.message && <p className={`status ${status.type}`}>{status.message}</p>}
    </section>
  );
}
