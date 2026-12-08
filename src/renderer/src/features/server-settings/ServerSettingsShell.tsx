import { Input } from '../../components/ui';
import { useMemo, useState, type ReactNode } from 'react';
import { Search, AlertCircle } from 'lucide-react';
import './ServerSettingsShell.css';

export type ServerSettingsItem = { id: string; label: string; description: string };
type Props = {
  items: ServerSettingsItem[];
  activeCategory: string;
  onCategoryChange: (id: string) => void;
  hasUnsavedChanges: boolean;
  children: ReactNode;
};

export function ServerSettingsShell({ items, activeCategory, onCategoryChange, hasUnsavedChanges, children }: Props) {
  const [query, setQuery] = useState('');
  const filteredItems = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized) return items;
    return items.filter((item) => (item.label + ' ' + item.description).toLocaleLowerCase().includes(normalized));
  }, [items, query]);

  return (
    <div className="hr-server-settings-shell">
      <aside className="hr-server-settings-nav" aria-label="Категории настроек пространства">
        <label className="hr-server-settings-search">
          <Search size={15} aria-hidden="true" />
          <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Найти настройки…" aria-label="Поиск по категориям настроек" />
        </label>
        <nav>
          {filteredItems.map((item) => (
            <button key={item.id} type="button" className={activeCategory === item.id ? 'active' : ''}
              aria-current={activeCategory === item.id ? 'page' : undefined}
              onClick={() => onCategoryChange(item.id)}>
              <strong>{item.label}</strong><small>{item.description}</small>
            </button>
          ))}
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
