import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { motionTransition } from '../../lib/motion';
import { Button, Field, Input, Select, Textarea } from '../../components/ui';
import './CreateServerModal.css';

export type CreateServerInput = {
  name: string;
  description: string;
  icon: string;
  banner_url: string;
  template: 'community' | 'team' | 'study' | 'blank';
  default_notifications: 'all' | 'mentions';
  verification_level: 'none' | 'low' | 'medium' | 'high';
  include_voice_channel: boolean;
};

const templates = [
  { id: 'community', name: 'Сообщество', detail: 'Общение, объявления и общий голосовой канал.' },
  { id: 'team', name: 'Команда', detail: 'Общий канал, планирование и комната для встреч.' },
  { id: 'study', name: 'Учёба', detail: 'Обсуждения, материалы и комната для занятий.' },
  { id: 'blank', name: 'С нуля', detail: 'Только базовый канал — остальное настроите сами.' }
] as const;

export function CreateServerModal({ onClose, onCreate }: {
  onClose: () => void;
  onCreate: (input: CreateServerInput) => Promise<void>;
}) {
  const [isOpen, setIsOpen] = useState(true);
  const requestClose = () => setIsOpen(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [template, setTemplate] = useState<CreateServerInput['template']>('community');
  const [notifications, setNotifications] = useState<CreateServerInput['default_notifications']>('all');
  const [verification, setVerification] = useState<CreateServerInput['verification_level']>('low');
  const [includeVoice, setIncludeVoice] = useState(true);
  const [status, setStatus] = useState<{ type: 'idle' | 'loading' | 'error'; message?: string }>({ type: 'idle' });

  async function submit(event: FormEvent) {
    event.preventDefault();
    setStatus({ type: 'loading', message: 'Создаём пространство и настраиваем каналы…' });
    try {
      await onCreate({
        name: name.trim(), description: description.trim(), icon: icon.trim(),
        banner_url: bannerUrl.trim(), template, default_notifications: notifications,
        verification_level: verification, include_voice_channel: includeVoice
      });
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
    }
  }

  return (
    <AnimatePresence onExitComplete={onClose}>
      {isOpen && <motion.div key="create-server-backdrop" className="modal-backdrop hr-create-server-backdrop"
        initial="hidden" animate="visible" exit="exit"
        variants={{
          hidden: { opacity: 0 },
          visible: { opacity: 1 },
          exit: { opacity: 0 }
        }}
        transition={motionTransition('slow', 'out')}
        onMouseDown={(event) => {
          if (event.target === event.currentTarget && status.type !== 'loading') requestClose();
        }}>
      <motion.form className="modal-panel hr-create-server-modal" onSubmit={submit}
        variants={{
          hidden: { opacity: 0, y: 12, scale: .98 },
          visible: { opacity: 1, y: 0, scale: 1 },
          exit: { opacity: 0, y: 8, scale: .98 }
        }}
        transition={motionTransition('enter', 'spring')}>
        <header>
          <div><p className="eyebrow">НОВОЕ ПРОСТРАНСТВО</p><h2>Создай место для своей команды</h2></div>
          <button type="button" className="ghost-icon" onClick={requestClose} disabled={status.type === 'loading'} aria-label="Закрыть">×</button>
        </header>
        <section className="hr-create-server-templates">
          <h3>С чего начнём?</h3>
          <div>
            {templates.map((item) => <button key={item.id} type="button"
              className={template === item.id ? 'selected' : ''}
              aria-pressed={template === item.id}
              onClick={() => setTemplate(item.id)}>
              <strong>{item.name}</strong><small>{item.detail}</small>
            </button>)}
          </div>
        </section>
        <div className="hr-create-server-fields">
          <Field label="Название пространства">
            <Input value={name} onChange={(event) => setName(event.target.value)} minLength={3} maxLength={48} required placeholder="Например, Hearth Lab" />
          </Field>
          <Field label="Описание">
            <Textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={240} rows={2} placeholder="Для чего создано это пространство?" />
          </Field>
          <Field label="Ссылка на иконку">
            <Input type="url" value={icon} onChange={(event) => setIcon(event.target.value)} maxLength={512} placeholder="https://…" />
          </Field>
          <Field label="Ссылка на баннер">
            <Input type="url" value={bannerUrl} onChange={(event) => setBannerUrl(event.target.value)} maxLength={512} placeholder="https://…" />
          </Field>
          <div className="hr-create-server-options">
            <Field label="Уведомления по умолчанию">
              <Select value={notifications} onChange={(event) => setNotifications(event.target.value as CreateServerInput['default_notifications'])}>
                <option value="all">Все сообщения</option><option value="mentions">Только упоминания</option>
              </Select>
            </Field>
            <Field label="Проверка новых участников">
              <Select value={verification} onChange={(event) => setVerification(event.target.value as CreateServerInput['verification_level'])}>
                <option value="none">Без проверки</option><option value="low">Базовая</option>
                <option value="medium">Средняя</option><option value="high">Строгая</option>
              </Select>
            </Field>
          </div>
          <label className="hr-create-server-voice">
            <span><strong>Добавить голосовой канал</strong><small>Создать комнату для разговоров сразу</small></span>
            <Input type="checkbox" checked={includeVoice} onChange={(event) => setIncludeVoice(event.target.checked)} />
          </label>
        </div>
        {status.message && <p className={`status ${status.type === 'loading' ? 'muted' : 'error'}`}>{status.message}</p>}
        <footer>
          <Button type="button" variant="secondary" onClick={requestClose} disabled={status.type === 'loading'}>Отмена</Button>
          <Button type="submit" variant="primary" disabled={status.type === 'loading' || name.trim().length < 3}>Создать пространство</Button>
        </footer>
      </motion.form>
      </motion.div>}
    </AnimatePresence>
  );
}
