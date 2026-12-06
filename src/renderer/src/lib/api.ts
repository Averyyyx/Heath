import { resolveApiOrigin } from '../../../shared/api-origin.mjs';

// VITE_API_BASE is compiled into both the browser and Electron builds. This lets
// the desktop shell keep loading its local UI while account data and sockets use
// the shared hosted service. Without it, a page uses its own origin.
export const API_BASE = resolveApiOrigin(
  import.meta.env.VITE_API_BASE,
  typeof window !== 'undefined' ? window.location : undefined
);

const CSRF_HEADER = 'X-CSRF-Token';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'TRACE']);

let csrfToken: string | null = null;
let csrfPromise: Promise<string> | null = null;

async function requestCsrfToken() {
  const response = await fetch(`${API_BASE}/api/security/csrf-token`, {
    credentials: 'include'
  });
  if (!response.ok) {
    throw new Error('Не удалось получить CSRF токен');
  }
  const payload = (await response.json()) as { token?: string };
  if (!payload?.token) {
    throw new Error('Некорректный ответ CSRF сервера');
  }
  csrfToken = payload.token;
  return csrfToken;
}

export async function ensureCsrfToken(force = false) {
  if (!force && csrfToken) {
    return csrfToken;
  }
  if (!csrfPromise || force) {
    csrfPromise = requestCsrfToken().finally(() => {
      csrfPromise = null;
    });
  }
  return csrfPromise;
}

export function clearCsrfToken() {
  csrfToken = null;
}

export async function apiFetch(path: string, init: RequestInit = {}) {
  const method = (init.method || 'GET').toUpperCase();
  const headers = new Headers(init.headers || {});

  if (!SAFE_METHODS.has(method)) {
    const token = await ensureCsrfToken();
    headers.set(CSRF_HEADER, token);
  }

  const absoluteUrl = path.startsWith('http') ? path : `${API_BASE}${path}`;
  const response = await fetch(absoluteUrl, {
    ...init,
    method,
    headers,
    credentials: init.credentials ?? 'include'
  });

  const refreshed = response.headers.get(CSRF_HEADER);
  if (refreshed) {
    csrfToken = refreshed;
  }

  if (!response.ok && response.status === 403) {
    clearCsrfToken();
  }

  return response;
}
