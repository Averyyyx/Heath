'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createAllowedOrigins } = require('./origins');

test('hosted production combines the public site and explicitly configured Electron origin', () => {
  assert.deepEqual(
    createAllowedOrigins({
      clientOrigin: 'https://hearth.example.invalid',
      corsOrigin: 'https://hearth.example.invalid,http://127.0.0.1:4000',
      isProduction: true
    }),
    ['https://hearth.example.invalid', 'http://127.0.0.1:4000']
  );
});

test('hosted production does not silently allow local origins', () => {
  assert.deepEqual(
    createAllowedOrigins({
      clientOrigin: 'https://hearth.example.invalid',
      isProduction: true
    }),
    ['https://hearth.example.invalid']
  );
});

test('development and embedded desktop retain local origins', () => {
  assert.deepEqual(
    createAllowedOrigins({ clientOrigin: 'http://localhost:4000', isDesktop: true }),
    ['http://localhost:4000', 'http://127.0.0.1:4000']
  );
});

test('origin entries are trimmed, deduplicated and empty entries are ignored', () => {
  assert.deepEqual(
    createAllowedOrigins({
      corsOrigin: ' https://one.example.invalid, ,https://two.example.invalid,https://one.example.invalid ',
      isProduction: true
    }),
    ['https://one.example.invalid', 'https://two.example.invalid']
  );
});
