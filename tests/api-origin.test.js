'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

test('Electron can target the hosted API instead of its embedded server', async () => {
  const { resolveApiOrigin } = await import('../src/shared/api-origin.mjs');
  assert.equal(
    resolveApiOrigin('https://hearth.example.invalid/', {
      protocol: 'http:',
      origin: 'http://127.0.0.1:4000',
      port: '4000'
    }),
    'https://hearth.example.invalid'
  );
});

test('browser production defaults to the page origin', async () => {
  const { resolveApiOrigin } = await import('../src/shared/api-origin.mjs');
  assert.equal(
    resolveApiOrigin(undefined, {
      protocol: 'https:',
      origin: 'https://hearth.example.invalid',
      port: ''
    }),
    'https://hearth.example.invalid'
  );
});

test('Vite development uses the local API fallback when no explicit origin is set', async () => {
  const { resolveApiOrigin } = await import('../src/shared/api-origin.mjs');
  assert.equal(
    resolveApiOrigin(undefined, {
      protocol: 'http:',
      origin: 'http://localhost:5173',
      port: '5173'
    }),
    'http://localhost:4000'
  );
});

test('configured API origins are trimmed and trailing slashes are removed', async () => {
  const { resolveApiOrigin } = await import('../src/shared/api-origin.mjs');
  assert.equal(resolveApiOrigin('  https://api.example.invalid///  ', undefined), 'https://api.example.invalid');
});
