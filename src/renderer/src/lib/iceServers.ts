import { apiFetch } from './api';

const FALLBACK: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
let cached: RTCIceServer[] = FALLBACK;
let loading: Promise<void> | null = null;

// Список приходит с сервера (там может быть TURN). Звонок создаётся синхронно, поэтому берём кэш,
// а загрузку запускаем заранее при входе в приложение.
export function loadIceServers(): Promise<void> {
  loading ??= apiFetch('/api/calls/ice-servers')
    .then(async (response) => {
      if (!response.ok) return;
      const data = await response.json().catch(() => null);
      if (Array.isArray(data?.iceServers) && data.iceServers.length) cached = data.iceServers as RTCIceServer[];
    })
    .catch(() => {})
    .finally(() => { loading = null; });
  return loading;
}

export function getIceConfig(): RTCConfiguration {
  return { iceServers: cached };
}
