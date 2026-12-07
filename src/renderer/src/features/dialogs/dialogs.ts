export type DialogRequest =
  | { kind: 'confirm'; title: string; message: string; confirmLabel: string; danger: boolean; resolve: (value: boolean) => void }
  | { kind: 'alert'; title: string; message: string; resolve: () => void }
  | { kind: 'prompt'; title: string; message: string; placeholder: string; confirmLabel: string; resolve: (value: string | null) => void };

type Listener = (request: DialogRequest | null) => void;
const queue: DialogRequest[] = [];
let listener: Listener | null = null;

function publish() { listener?.(queue[0] ?? null); }
function push(request: DialogRequest) { queue.push(request); publish(); }

export function subscribeDialogs(next: Listener) {
  listener = next;
  publish();
  return () => { if (listener === next) listener = null; };
}

export function settleDialog(request: DialogRequest, value?: boolean | string | null) {
  const index = queue.indexOf(request);
  if (index >= 0) queue.splice(index, 1);
  if (request.kind === 'confirm') request.resolve(value === true);
  else if (request.kind === 'prompt') request.resolve(typeof value === 'string' ? value : null);
  else request.resolve();
  publish();
}

export function askConfirm(message: string, options: { title?: string; confirmLabel?: string; danger?: boolean } = {}): Promise<boolean> {
  return new Promise((resolve) => push({ kind: 'confirm', title: options.title ?? 'Подтвердите действие', message, confirmLabel: options.confirmLabel ?? 'Продолжить', danger: options.danger ?? false, resolve }));
}

export function showAlert(message: string, title = 'Не получилось'): Promise<void> {
  return new Promise((resolve) => push({ kind: 'alert', title, message, resolve }));
}

export function askText(message: string, options: { title?: string; placeholder?: string; confirmLabel?: string } = {}): Promise<string | null> {
  return new Promise((resolve) => push({ kind: 'prompt', title: options.title ?? 'Введите значение', message, placeholder: options.placeholder ?? '', confirmLabel: options.confirmLabel ?? 'Готово', resolve }));
}
