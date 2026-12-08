import { Input } from '../../components/ui';
import { useMemo, useState, type ReactNode } from 'react';
import { Search, AlertCircle, type LucideIcon } from 'lucide-react';
import './ServerSettingsShell.css';

export type ServerSettingsItem = { id: string; label: string; description: string; icon?: LucideIcon; group?: string };
type Props = {
  serverName: string;
  serverIcon?: ReactNode;
  items: ServerSettingsItem[];
  activeCategory: string;
  onCategoryChange: (id: string) => void;
  hasUnsavedChanges: boolean;
  children: ReactNode;
};

export function ServerSettingsShell({ serverName, serverIcon, items, activeCategory, onCategoryChange, hasUnsavedChanges, children }: Props) {
  const [query, setQuery] = useState('');
  const filteredItems = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized) return items;
    return items.filter((item) => (item.label + ' ' + item.description).toLocaleLowerCase().includes(normalized));
  }, [items, query]);

  return (
    <div className="hr-server-settings-shell">
      <aside className="hr-server-settings-nav" aria-label="Категории настроек пространства">
        <header className="hr-server-settings-title">
          <span className="hr-server-settings-badge" aria-hidden="true">{serverIcon || serverName.trim().charAt(0).toLocaleUpperCase()}</span>
          <strong>{serverName}</strong>
        </header>
        <label className="hr-server-settings-search">
          <Search size={15} aria-hidden="true" />
          <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Найти настройки…" aria-label="Поиск по категориям настроек" />
        </label>
        <nav>
          {filteredItems.map((item, index) => {
            const Icon = item.icon;
            const showGroup = item.group && item.group !== filteredItems[index - 1]?.group;
            return <div key={item.id} className="hr-server-settings-entry">
              {showGroup && <p className="hr-server-settings-group">{item.group}</p>}
              <button type="button" className={activeCategory === item.id ? 'active' : ''} data-danger={item.id === 'danger' ? 'true' : undefined}
                aria-current={activeCategory === item.id ? 'page' : undefined} data-tooltip={item.description}
                onClick={() => onCategoryChange(item.id)}>
                {Icon && <Icon size={16} aria-hidden="true" />}<span>{item.label}</span>
              </button>
            </div>;
          })}
          {!filteredItems.length && <p className="hr-server-settings-no-results">Ничего не найдено</p>}
        </nav>
      </aside>
      <div className="hr-server-settings-content">
        {hasUnsavedChanges && <div className="hr-unsaved-settings" role="status">
          <AlertCircle size={16} /><strong>Есть несохранённые изменения</strong>
          <span>Сохрани изменения перед тем, как покинуть раздел.</span>
        </div>}
        {children}
      </div>
    </div>
  );
}
