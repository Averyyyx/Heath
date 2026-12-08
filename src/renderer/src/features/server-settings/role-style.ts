import type { CSSProperties } from 'react';
import type { ServerRole } from '../../types';

export const ROLE_COLOR_PRESETS = ['#D97757', '#E06C75', '#E5A84B', '#6FAF8E', '#58A6C8', '#7886D8', '#A77BC8', '#D36F9B'] as const;
export const DEFAULT_GRADIENT_END = '#E5A84B';

export type RoleStyleKind = 'solid' | 'gradient' | 'animated';

export function roleStyleKind(role: Pick<ServerRole, 'gradient_color' | 'animation'>): RoleStyleKind {
  if (role.animation !== 'none') return 'animated';
  return role.gradient_color ? 'gradient' : 'solid';
}

export function roleFontFamily(font: ServerRole['font_family']): string {
  if (font === 'serif') return 'Georgia, serif';
  if (font === 'mono') return 'ui-monospace, monospace';
  return 'inherit';
}

export function roleBackground(role: Pick<ServerRole, 'color' | 'gradient_color'>): string {
  return role.gradient_color ? 'linear-gradient(110deg, ' + role.color + ', ' + role.gradient_color + ')' : role.color;
}

export function roleSwatchStyle(role: Pick<ServerRole, 'color' | 'gradient_color'>): CSSProperties {
  return { background: roleBackground(role) };
}

export function patchForStyleKind(kind: RoleStyleKind, role: ServerRole): Partial<ServerRole> {
  if (kind === 'solid') return { gradient_color: '', animation: 'none' };
  const gradient_color = role.gradient_color || DEFAULT_GRADIENT_END;
  if (kind === 'gradient') return { gradient_color, animation: 'none' };
  return { gradient_color, animation: role.animation === 'none' ? 'shimmer' : role.animation };
}

export const PERMISSION_DESCRIPTIONS: Record<number, string> = {
  1: 'Полный доступ ко всем возможностям пространства. Выдавайте осторожно.',
  2: 'Менять название, описание, иконку и общие настройки.',
  4: 'Создавать роли, менять их и назначать участникам.',
  8: 'Создавать, переименовывать и удалять каналы и категории.',
  16: 'Видеть каналы пространства.',
  32: 'Писать сообщения в текстовых каналах.',
  64: 'Удалять чужие сообщения и закреплять важные.',
  128: 'Заходить в голосовые каналы.',
  256: 'Включать микрофон в голосовых каналах.',
  512: 'Показывать экран и камеру.',
  1024: 'Голос участника слышен громче остальных.'
};
