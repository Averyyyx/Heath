import { apiFetch } from './api';

const FALLBACK: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const CACHE_TTL_MS = 45 * 60 * 1000;
let cached: RTCIceServer[] = FALLBACK;
let loadedAt = 0;
let loading: Promise<void> | null = null;

// TURN credentials expire after an hour; refresh before expiry and coalesce concurrent requests.
export function loadIceServers(force = false): Promise<void> {
  if (!force && loadedAt && Date.now() - loadedAt < CACHE_TTL_MS) return Promise.resolve();
  if (!loading) {
    loading = apiFetch('/api/calls/ice-servers')
      .then(async (response) => {
        if (!response.ok) return;
        const data = await response.json().catch(() => null);
        if (Array.isArray(data?.iceServers) && data.iceServers.length) {
          cached = data.iceServers as RTCIceServer[];
          loadedAt = Date.now();
        }
      })
      .catch(() => {})
      .finally(() => { loading = null; });
  }
  return loading;
}

export function getIceConfig(): RTCConfiguration {
  return { iceServers: cached };
}
