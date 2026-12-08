export function resolveApiOrigin(configuredBase, location) {
  if (typeof configuredBase === 'string' && configuredBase.trim()) {
    let parsed;
    try {
      parsed = new URL(configuredBase.trim().replace(/\/+$/, ''));
    } catch {
      throw new Error('VITE_API_BASE must be a valid HTTP(S) origin.');
    }
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password ||
      parsed.pathname !== '/' || parsed.search || parsed.hash) {
      throw new Error('VITE_API_BASE must be an origin without credentials, path, query, or fragment.');
    }
    const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
    if (parsed.protocol !== 'https:' && !loopbackHosts.has(parsed.hostname)) {
      throw new Error('Remote Hearth API origins must use HTTPS.');
    }
    return parsed.origin;
  }

  if (location) {
    const protocol = location.protocol;
    const origin = location.origin;
    const port = String(location.port || '');
    const isHttp = protocol === 'http:' || protocol === 'https:';
    if (isHttp && port !== '5173' && typeof origin === 'string' && origin) {
      return origin;
    }
  }

  return 'http://localhost:4000';
}
