import { Input } from '../../components/ui';
import { ThemePalettePicker } from './ThemePalettePicker';
import { t } from '../../lib/strings';

export type AppearanceSettingsValue = {
  theme: string;
  accent: string;
  background_url: string;
  reduce_motion: boolean;
  badges: string[];
};

type AppearanceStatus = { type: 'idle' | 'loading' | 'success' | 'error'; message?: string };

type AppearanceSettingsProps = {
  settings: AppearanceSettingsValue | null;
  hasPlus: boolean;
  saving: boolean;
  status: AppearanceStatus;
  onSave: (patch: Partial<AppearanceSettingsValue>) => Promise<void>;
  onBackgroundChange: (value: string) => void;
  onOpenPlus: () => void;
};

const themeOptions = ['light', 'dark', 'system'] as const;
const themeLabels: Record<(typeof themeOptions)[number], string> = {
  light: t('themeLight'),
  dark: t('themeDark'),
  system: t('themeSystem')
};

export function AppearanceSettings({
  settings, hasPlus, saving, status, onSave, onBackgroundChange, onOpenPlus
}: AppearanceSettingsProps) {
  if (!settings) return <p className="muted">Загружаем…</p>;

  return (
    <div className="settings-section">
      <h2>Оформление</h2>
      <p className="muted">Тема интерфейса: светлая, тёмная или как в системе.</p>
      <div className="settings-group">
        <h3>Тема</h3>
        <div className="option-grid">
          {themeOptions.map((theme) => (
            <button key={theme} className={`option-card ${settings.theme === theme ? 'selected' : ''}`}
              onClick={() => void onSave({ theme })} disabled={saving}>
              <span className="swatch" data-theme={theme} />
              <strong>{themeLabels[theme]}</strong>
            </button>
          ))}
        </div>
      </div>
      <div className="settings-group">
        <h3>Цветовая палитра</h3>
        <p className="muted">У каждой палитры есть светлый и тёмный вариант. Hearth Plus открывает дополнительные спокойные палитры и мягкие градиентные акценты.</p>
        <ThemePalettePicker value={settings.accent} hasPlus={hasPlus}
          onSelect={(accent) => void onSave({ accent })} onOpenPlus={onOpenPlus} />
      </div>
      <div className="settings-group">
        <label>
          <span>Фоновое изображение</span>
          <Input type="url" placeholder="https://example.com/wallpaper.png"
            value={settings.background_url} onChange={(event) => onBackgroundChange(event.target.value)}
            onBlur={() => void onSave({ background_url: settings.background_url })} disabled={saving} />
        </label>
      </div>
      <label className="toggle">
        <Input type="checkbox" checked={settings.reduce_motion}
          onChange={(event) => void onSave({ reduce_motion: event.target.checked })} disabled={saving} />
        <span>Уменьшить анимации</span>
      </label>
      {status.message && <p className={`status ${status.type}`}>{status.message}</p>}
    </div>
  );
}
