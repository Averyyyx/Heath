import { Layers, Save, Trash2, X } from 'lucide-react';
import { Input } from '../../components/ui';
import './RoleEditor.css';
import { hasServerPermission } from '../../lib/server-permissions';
import { PERMISSION_FLAGS } from '../../lib/server-permission-flags';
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
  onClose: () => void;
};

export function RoleEditor({ server, roleDrafts, status, hasPlus, onCreate, onDraftChange, onTogglePermission, onSave, onDelete, onClose }: Props) {
  return (
    <section className="manager-card">
      <header>
        <Layers size={18} />
        <div><h3>Роли и разрешения</h3><p className="muted">Определите иерархию, оформление и доступ.</p></div>
        <button className="ghost" type="button" onClick={onCreate}>+ Создать роль</button>
        <button className="ghost-icon" type="button" aria-label="Закрыть редактор ролей" onClick={onClose}><X size={16} /></button>
      </header>
      {!hasPlus && <p className="role-plus-notice">Градиенты, анимация и шрифты доступны с Hearth Plus. Обычный цвет роли остаётся доступен всем.</p>}
      <div className="role-grid">
        {server.roles.map((role) => {
          const draft = roleDrafts[role.id] || role;
          const canManageRole = role.can_manage !== false;
          const styleLocked = !hasPlus || !canManageRole;
          const fontFamily = draft.font_family === 'serif' ? 'Georgia, serif' : draft.font_family === 'mono' ? 'ui-monospace, monospace' : 'inherit';
          return <article key={role.id} className="role-card" style={{ borderColor: draft.color }}>
            <div className="role-header">
              <Input value={draft.name} disabled={!canManageRole} onChange={(event) => onDraftChange(role.id, { name: event.target.value })} />
              <label className="role-position-field">Позиция<Input type="number" value={draft.position} disabled={!canManageRole} onChange={(event) => onDraftChange(role.id, { position: Number(event.target.value) })} /></label>
            </div>
            <div className="role-style-preview" data-animation={draft.animation} style={{
              background: draft.gradient_color ? 'linear-gradient(110deg, ' + draft.color + ', ' + draft.gradient_color + ')' : draft.color,
              fontFamily
            }}><span>{draft.name || 'Название роли'}</span></div>
            <div className="role-style-controls">
              <div className="role-style-field">
                <strong>Цвет роли</strong>
                <div className="role-color-presets">
                  {['#D97757', '#E06C75', '#E5A84B', '#6FAF8E', '#58A6C8', '#7886D8', '#A77BC8', '#D36F9B'].map((color) =>
                    <button key={color} type="button" className={draft.color.toLowerCase() === color.toLowerCase() ? 'selected' : ''} style={{ background: color }} aria-label={'Выбрать цвет ' + color} disabled={!canManageRole} onClick={() => onDraftChange(role.id, { color })} />
                  )}
                </div>
                <div className="role-color-inputs">
                  <Input type="color" value={draft.color} disabled={!canManageRole} onChange={(event) => onDraftChange(role.id, { color: event.target.value })} />
                  <Input value={draft.color} maxLength={7} disabled={!canManageRole} aria-label="HEX цвет роли" onChange={(event) => onDraftChange(role.id, { color: event.target.value })} />
                </div>
              </div>
              <div className="role-style-field">
                <strong>Градиент <small>Hearth Plus</small></strong>
                <div className="role-color-inputs">
                  <Input type="color" value={draft.gradient_color || draft.color} disabled={styleLocked} onChange={(event) => onDraftChange(role.id, { gradient_color: event.target.value })} />
                  <Input value={draft.gradient_color} placeholder="Отключён" maxLength={7} disabled={styleLocked} aria-label="HEX цвет градиента" onChange={(event) => onDraftChange(role.id, { gradient_color: event.target.value })} />
                  <button type="button" className="ghost" disabled={styleLocked || !draft.gradient_color} onClick={() => onDraftChange(role.id, { gradient_color: '' })}>Сбросить</button>
                </div>
              </div>
              <div className="role-style-field">
                <strong>Анимация <small>Hearth Plus</small></strong>
                <div className="role-style-options">
                  {([{ value: 'none', label: 'Без анимации' }, { value: 'shimmer', label: 'Мерцание' }, { value: 'pulse', label: 'Пульсация' }] as const).map((item) =>
                    <button key={item.value} type="button" className={draft.animation === item.value ? 'selected' : ''} disabled={styleLocked} onClick={() => onDraftChange(role.id, { animation: item.value })}>{item.label}</button>
                  )}
                </div>
              </div>
              <div className="role-style-field">
                <strong>Шрифт <small>Hearth Plus</small></strong>
                <div className="role-style-options">
                  {([{ value: 'default', label: 'Стандартный' }, { value: 'serif', label: 'Serif' }, { value: 'mono', label: 'Mono' }] as const).map((item) =>
                    <button key={item.value} type="button" className={draft.font_family === item.value ? 'selected' : ''} disabled={styleLocked} onClick={() => onDraftChange(role.id, { font_family: item.value })}>{item.label}</button>
                  )}
                </div>
              </div>
            </div>
            <div className="permissions-grid">
              {PERMISSION_FLAGS.map((flag) => <label key={role.id + '-' + flag.value}>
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
