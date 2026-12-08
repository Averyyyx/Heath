export function createClientRequestId(): string {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === 'function') return cryptoApi.randomUUID();
  return 'req-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}

// Один и тот же запрос (та же подпись) повторяется с тем же идентификатором, поэтому двойное нажатие не создаёт дубль.
export function stableRequestId(ref: { current: { signature: string; id: string } | null }, signature: string): string {
  if (!ref.current || ref.current.signature !== signature) ref.current = { signature, id: createClientRequestId() };
  return ref.current.id;
}
