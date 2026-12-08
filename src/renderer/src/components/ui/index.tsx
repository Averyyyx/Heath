import { Children, forwardRef, isValidElement, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, InputHTMLAttributes, KeyboardEvent, ReactElement, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { ChevronDown, X } from 'lucide-react';

type FieldProps = { label: string; hint?: string; error?: string; children: ReactNode; className?: string };
export function Field({ label, hint, error, children, className = '' }: FieldProps) {
  return <label className={`hr-field ${className}`}>
    <span>{label}</span>
    <div className="hr-field-control">{children}</div>
    {(error || hint) && <small className={error ? 'hr-field-error' : 'hr-field-hint'}>{error || hint}</small>}
  </label>;
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(props, ref) {
  const toggle = props.type === 'checkbox' ? 'hr-switch-input ' : '';
  return <input {...props} ref={ref} className={`hr-input ${toggle}${props.className || ''}`} />;
});

export function Checkbox(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  return <input {...props} type="checkbox" className={`hr-checkbox ${props.className || ''}`} />;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(props, ref) {
  return <textarea {...props} ref={ref} className={`hr-textarea ${props.className || ''}`} />;
});

type SelectOptionProps = { value?: string | number; disabled?: boolean; children?: ReactNode };

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  const {
    children, value, defaultValue, onChange, disabled = false, className = '', id, name, required,
    'aria-label': ariaLabel, 'aria-labelledby': ariaLabelledBy, 'aria-describedby': ariaDescribedBy,
    'aria-invalid': ariaInvalid, form
  } = props;
  const listboxId = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const nativeRef = useRef<HTMLSelectElement>(null);
  const [open, setOpen] = useState(false);
  const [internalValue, setInternalValue] = useState(String(defaultValue ?? ''));
  const [activeIndex, setActiveIndex] = useState(0);
  const options = useMemo(() => Children.toArray(children).filter(isValidElement).map((child) => {
    const option = child as ReactElement<SelectOptionProps>;
    return { value: String(option.props.value ?? ''), label: option.props.children, disabled: Boolean(option.props.disabled) };
  }), [children]);
  const currentValue = value === undefined ? internalValue : String(Array.isArray(value) ? value[0] ?? '' : value);
  const selectedIndex = options.findIndex((option) => option.value === currentValue);
  const selected = options[selectedIndex];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  function chooseOption(index: number) {
    const option = options[index];
    if (!option || option.disabled || disabled) return;
    setInternalValue(option.value);
    const native = nativeRef.current;
    if (native && native.value !== option.value) {
      native.value = option.value;
      native.dispatchEvent(new Event('change', { bubbles: true }));
    }
    setOpen(false);
  }

  function moveActive(direction: number) {
    if (!options.length) return;
    let index = activeIndex;
    for (let count = 0; count < options.length; count += 1) {
      index = (index + direction + options.length) % options.length;
      if (!options[index].disabled) { setActiveIndex(index); return; }
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(selectedIndex >= 0 ? selectedIndex : options.findIndex((option) => !option.disabled));
      } else moveActive(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(selectedIndex >= 0 ? selectedIndex : options.findIndex((option) => !option.disabled));
      } else chooseOption(activeIndex);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
    }
  }

  function toggleOpen() {
    setOpen((current) => {
      if (!current) setActiveIndex(selectedIndex >= 0 ? selectedIndex : options.findIndex((option) => !option.disabled));
      return !current;
    });
  }

  return <span ref={rootRef} className="hr-select-wrap">
    <select ref={nativeRef} className="hr-select-native" aria-hidden="true" tabIndex={-1}
      value={currentValue} name={name} form={form} required={required} disabled={disabled} onChange={onChange}>
      {children}
    </select>
    <button id={id} type="button" className={`hr-select hr-select-trigger ${className}`} disabled={disabled}
      role="combobox" aria-haspopup="listbox" aria-controls={listboxId} aria-expanded={open} aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy} aria-describedby={ariaDescribedBy} aria-invalid={ariaInvalid}
      onClick={toggleOpen} onKeyDown={handleKeyDown}>
      <span>{selected?.label ?? options[0]?.label ?? 'Выбрать…'}</span><ChevronDown size={15} aria-hidden="true" />
    </button>
    {open && <div id={listboxId} className="hr-select-menu" role="listbox" aria-label={ariaLabel || 'Варианты'}>
      {options.map((option, index) => <button key={option.value + '-' + index} type="button" role="option"
        aria-selected={option.value === currentValue} className={`hr-select-option ${index === activeIndex ? 'active' : ''}`}
        disabled={option.disabled} onMouseEnter={() => setActiveIndex(index)} onClick={() => chooseOption(index)}>
        {option.label}
      </button>)}
    </div>}
  </span>;
}

type SwitchProps = { checked: boolean; onChange: (checked: boolean) => void; label: string; disabled?: boolean };
export function Switch({ checked, onChange, label, disabled = false }: SwitchProps) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled}
    className={`hr-switch ${checked ? 'checked' : ''}`} onClick={() => onChange(!checked)}><span /></button>;
}

type SliderProps = { value: number; min?: number; max?: number; step?: number; onChange: (value: number) => void; label: string; valueLabel?: string; disabled?: boolean };
export function Slider({ value, min = 0, max = 100, step = 1, onChange, label, valueLabel, disabled = false }: SliderProps) {
  return <label className="hr-slider"><span>{label}</span><input type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(event) => onChange(Number(event.target.value))} /><output>{valueLabel ?? value}</output></label>;
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md' | 'lg' };
export function Button({ variant = 'secondary', size = 'md', className = '', ...props }: ButtonProps) {
  return <button {...props} className={`hr-ui-button ${variant} ${size} ${className}`} />;
}

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { label: string; shortcut?: string };
export function IconButton({ label, shortcut, children, className = '', ...props }: IconButtonProps) {
  return <button {...props} type={props.type || 'button'} aria-label={label} data-tooltip={label} data-shortcut={shortcut || undefined}
    className={`hr-icon-button ${className}`}>{children}</button>;
}

export function Tooltip({ label, shortcut, children }: { label: string; shortcut?: string; children: ReactNode }) {
  return <span className="hr-tooltip" data-tooltip={label} data-shortcut={shortcut || undefined}>{children}</span>;
}

type ModalProps = { title: string; onClose: () => void; children: ReactNode; width?: 'form' | 'wide'; footer?: ReactNode };
export function Modal({ title, onClose, children, width = 'form', footer }: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const focusable = () => panel?.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])') || [];
    focusable()[0]?.focus();
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return; }
      if (event.key !== 'Tab') return;
      const items = Array.from(focusable());
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => { document.removeEventListener('keydown', onKeyDown); previous?.focus?.(); };
  }, [onClose]);
  return <div className="hr-ui-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div ref={panelRef} className={`hr-ui-modal ${width}`} role="dialog" aria-modal="true" aria-label={title}>
      <header><h2>{title}</h2><IconButton label="Закрыть" onClick={onClose}><X size={17} /></IconButton></header>
      <div className="hr-ui-modal-content">{children}</div>
      {footer && <footer>{footer}</footer>}
    </div>
  </div>;
}
