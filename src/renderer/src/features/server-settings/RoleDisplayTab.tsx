import { Sparkles } from 'lucide-react';
import { Input } from '../../components/ui';
import { PlusChip } from '../premium/PlusChip';
import { DEFAULT_GRADIENT_END, ROLE_COLOR_PRESETS, patchForStyleKind, roleBackground, roleFontFamily, roleStyleKind, type RoleStyleKind } from './role-style';
import type { ServerRole } from '../../types';

type Props = {
  role: ServerRole;
  draft: ServerRole;
  hasPlus: boolean;
  onChange: (patch: Partial<ServerRole>) => void;
};

const STYLE_CARDS: { kind: RoleStyleKind; label: string; plus: boolean }[] = [
  { kind: 'solid', label: 'Одноцветный', plus: false },
  { kind: 'gradient', label: 'Градиент', plus: true },
  { kind: 'animated', label: 'Анимация', plus: true }
];
const ANIMATIONS = [{ value: 'shimmer', label: 'Мерцание' }, { value: 'pulse', label: 'Пульсация' }] as const;
const FONTS = [{ value: 'default', label: 'Стандартный' }, { value: 'serif', label: 'Serif' }, { value: 'mono', label: 'Mono' }] as const;

export function RoleDisplayTab({ role, draft, hasPlus, onChange }: Props) {
  const canManage = role.can_manage !== false;
  const styleLocked = !hasPlus || !canManage;
  const kind = roleStyleKind(draft);
  return <div className="hr-role-tab">
    <label className="hr-role-field"><strong>Название роли</strong>
      <Input value={draft.name} disabled={!canManage} maxLength={32} onChange={(event) => onChange({ name: event.target.value })} />
    </label>
    <label className="hr-role-field hr-role-field-narrow"><strong>Приоритет</strong>
      <Input type="number" value={draft.position} disabled={!canManage} onChange={(event) => onChange({ position: Number(event.target.value) })} />
      <small>Роли с большим числом выше в списке и сильнее влияют на цвет имени.</small>
    </label>

    <div className="hr-role-field"><strong>Стиль роли</strong>
      <div className="hr-role-style-cards" role="radiogroup" aria-label="Стиль роли">
        {STYLE_CARDS.map((card) => {
          const locked = card.plus && styleLocked;
          const preview = card.kind === 'solid' ? { ...draft, gradient_color: '' } : { ...draft, gradient_color: draft.gradient_color || DEFAULT_GRADIENT_END };
          return <button key={card.kind} type="button" role="radio" aria-checked={kind === card.kind} disabled={locked && kind !== card.kind}
            className={'hr-role-style-card' + (kind === card.kind ? ' selected' : '') + (card.plus ? ' plus' : '')}
            onClick={() => onChange(patchForStyleKind(card.kind, draft))}>
            <span className="hr-role-style-sample" data-animation={card.kind === 'animated' ? 'shimmer' : 'none'}
              style={{ background: roleBackground(preview) }}>{draft.name || 'Роль'}</span>
            <span className="hr-role-style-label">{card.label}{card.plus && <PlusChip compact />}</span>
          </button>;
        })}
      </div>
    </div>

    {!hasPlus && <div className="hr-plus-promo hr-plus-glow">
      <Sparkles size={18} aria-hidden="true" />
      <div><strong>Градиент, анимация и шрифты для ролей</strong>
        <p>Эти стили открываются с Hearth Plus. Обычный цвет роли доступен всем.</p></div>
    </div>}

    <div className="hr-role-field"><strong>Цвет роли</strong>
      <div className="hr-role-colors">
        {ROLE_COLOR_PRESETS.map((color) => <button key={color} type="button" disabled={!canManage}
          className={draft.color.toLowerCase() === color.toLowerCase() ? 'selected' : ''} style={{ background: color }}
          aria-label={'Выбрать цвет ' + color} onClick={() => onChange({ color })} />)}
      </div>
      <div className="hr-role-color-inputs">
        <Input type="color" value={draft.color} disabled={!canManage} aria-label="Выбрать цвет роли" onChange={(event) => onChange({ color: event.target.value })} />
        <Input value={draft.color} maxLength={7} disabled={!canManage} aria-label="HEX цвет роли" onChange={(event) => onChange({ color: event.target.value })} />
      </div>
    </div>

    {kind !== 'solid' && <div className="hr-role-field"><strong>Второй цвет градиента <PlusChip compact /></strong>
      <div className="hr-role-color-inputs">
        <Input type="color" value={draft.gradient_color || DEFAULT_GRADIENT_END} disabled={styleLocked} aria-label="Выбрать второй цвет" onChange={(event) => onChange({ gradient_color: event.target.value })} />
        <Input value={draft.gradient_color} maxLength={7} disabled={styleLocked} aria-label="HEX второго цвета градиента" onChange={(event) => onChange({ gradient_color: event.target.value })} />
      </div>
    </div>}

    {kind === 'animated' && <div className="hr-role-field"><strong>Тип анимации <PlusChip compact /></strong>
      <div className="hr-role-options">
        {ANIMATIONS.map((item) => <button key={item.value} type="button" className={draft.animation === item.value ? 'selected' : ''} disabled={styleLocked}
          onClick={() => onChange({ animation: item.value })}>{item.label}</button>)}
      </div>
    </div>}

    <div className="hr-role-field"><strong>Шрифт имени <PlusChip compact /></strong>
      <div className="hr-role-options">
        {FONTS.map((item) => <button key={item.value} type="button" className={draft.font_family === item.value ? 'selected' : ''} disabled={styleLocked}
          onClick={() => onChange({ font_family: item.value })}>{item.label}</button>)}
      </div>
    </div>

    <div className="hr-role-field"><strong>Как это выглядит</strong>
      <div className="hr-role-preview-surface">
        <span className="role-style-tag hr-role-preview" data-animation={draft.animation}
          style={{ background: roleBackground(draft), fontFamily: roleFontFamily(draft.font_family) }}>{draft.name || 'Название роли'}</span>
      </div>
    </div>
  </div>;
}
