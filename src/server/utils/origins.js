'use strict';

function createAllowedOrigins({ clientOrigin, corsOrigin, isProduction = false, isDesktop = false }) {
  const origins = [...new Set(
    [clientOrigin, corsOrigin]
      .filter(Boolean)
      .flatMap((value) => String(value).split(','))
      .map((origin) => origin.trim())
      .filter(Boolean)
  )];

  // Local origins are defaults only for development and the embedded desktop
  // server. Hosted production must opt in to a local Electron origin explicitly.
  if (!isProduction || isDesktop) {
    if (!origins.includes('http://localhost:4000')) origins.push('http://localhost:4000');
    if (!origins.includes('http://127.0.0.1:4000')) origins.push('http://127.0.0.1:4000');
  }

  return origins;
}

module.exports = { createAllowedOrigins };
