export function resolveApiOrigin(configuredBase, location) {
  if (typeof configuredBase === 'string' && configuredBase.trim()) {
    return configuredBase.trim().replace(/\/+$/, '');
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
