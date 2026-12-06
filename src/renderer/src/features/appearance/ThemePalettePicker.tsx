import { normalizePaletteChoice, type PaletteChoice } from '../../lib/theme';
import './ThemePalettePicker.css';

const palettes: Array<{ id: PaletteChoice; name: string; detail: string; plus: boolean }> = [
  { id: 'hearth', name: 'Ember', detail: 'Фирменная тёплая палитра', plus: false },
  { id: 'graphite', name: 'Graphite', detail: 'Холодный графит и сталь', plus: true },
  { id: 'sage', name: 'Sage', detail: 'Приглушённые природные оттенки', plus: true },
  { id: 'ocean', name: 'Ocean', detail: 'Спокойный сине-бирюзовый тон', plus: true },
  { id: 'plum', name: 'Plum', detail: 'Мягкий сливовый акцент', plus: true },
  { id: 'sand', name: 'Sand', detail: 'Тёплый песочный минимализм', plus: true },
  { id: 'ember-gradient', name: 'Ember Dusk', detail: 'Терракота, медь и шалфей в мягком градиенте', plus: true },
  { id: 'coast-gradient', name: 'Coastal Mist', detail: 'Стальной синий, морская пена и песок', plus: true }
];

type ThemePalettePickerProps = {
  value: string;
  hasPlus: boolean;
  onSelect: (palette: PaletteChoice) => void;
  onOpenPlus: () => void;
};

export function ThemePalettePicker({ value, hasPlus, onSelect, onOpenPlus }: ThemePalettePickerProps) {
  const selected = normalizePaletteChoice(value);
  return (
    <div className="hr-theme-palette-grid">
      {palettes.map((palette) => {
        const locked = palette.plus && !hasPlus;
        return (
          <button key={palette.id} type="button"
            className={`hr-theme-palette-card ${selected === palette.id ? 'selected' : ''} ${locked ? 'locked' : ''}`}
            data-palette={palette.id}
            aria-label={locked ? `${palette.name}, тема Hearth Plus` : `Выбрать тему ${palette.name}`}
            aria-pressed={selected === palette.id}
            onClick={() => locked ? onOpenPlus() : onSelect(palette.id)}>
            <span className="hr-theme-palette-preview"><i /><i /><i /></span>
            <span className="hr-theme-palette-copy"><strong>{palette.name}</strong><small>{palette.detail}</small></span>
            {palette.plus && <span className="hr-theme-plus-label">{locked ? 'PLUS · ЗАКРЫТО' : 'PLUS'}</span>}
          </button>
        );
      })}
    </div>
  );
}
