import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveApiOrigin } from './api-origin.mjs';

test('hosted API origins are normalized and must use HTTPS', () => {
  assert.equal(resolveApiOrigin('https://chat.example.test/', undefined), 'https://chat.example.test');
  assert.equal(resolveApiOrigin('http://127.0.0.1:4000/', undefined), 'http://127.0.0.1:4000');
  assert.throws(() => resolveApiOrigin('http://chat.example.test', undefined), /must use HTTPS/);
});

test('API origins reject credentials, paths, query strings and unsupported protocols', () => {
  for (const value of [
    'https://user:pass@chat.example.test',
    'https://chat.example.test/api',
    'https://chat.example.test?debug=1',
    'file:///tmp/hearth',
    'javascript:alert(1)'
  ]) {
    assert.throws(() => resolveApiOrigin(value, undefined));
  }
});

test('browser clients use their own origin and Vite development falls back to local API', () => {
  assert.equal(resolveApiOrigin(undefined, { protocol: 'https:', origin: 'https://chat.example.test', port: '' }), 'https://chat.example.test');
  assert.equal(resolveApiOrigin(undefined, { protocol: 'http:', origin: 'http://localhost:5173', port: '5173' }), 'http://localhost:4000');
});
