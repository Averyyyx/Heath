'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildIceServers } = require('./ice-servers');

test('returns public STUN only when nothing is configured', () => {
  const servers = buildIceServers({});
  assert.equal(servers.length, 1);
  assert.ok(servers[0].urls.every((url) => url.startsWith('stun:')));
});

test('adds TURN from environment with credentials', () => {
  const servers = buildIceServers({ HEARTH_TURN_URL: 'turn:turn.example.com:3478, turns:turn.example.com:5349', HEARTH_TURN_USERNAME: 'u', HEARTH_TURN_CREDENTIAL: 'p' });
  assert.deepEqual(servers[1], { urls: ['turn:turn.example.com:3478', 'turns:turn.example.com:5349'], username: 'u', credential: 'p' });
});

test('drops TURN without credentials and ignores invalid JSON', () => {
  assert.equal(buildIceServers({ HEARTH_TURN_URL: 'turn:x:3478' }).length, 1);
  assert.equal(buildIceServers({ HEARTH_ICE_SERVERS: '{bad' }).length, 1);
});

test('accepts HEARTH_ICE_SERVERS JSON and rejects non-ICE urls', () => {
  const env = { HEARTH_ICE_SERVERS: JSON.stringify([{ urls: 'turn:a:3478', username: 'x', credential: 'y' }, { urls: 'http://evil' }]) };
  const servers = buildIceServers(env);
  assert.equal(servers.length, 2);
  assert.equal(servers[1].username, 'x');
});

test('TURN credentials are generated per user with a bounded expiry', () => {
  const { createHmac } = require('node:crypto');
  const now = 1_700_000_000_000;
  const secret = 'turn-shared-secret-for-tests';
  const servers = buildIceServers({
    HEARTH_TURN_URL: 'turn:relay.example.test:3478?transport=udp,turn:relay.example.test:3478?transport=tcp',
    HEARTH_TURN_SHARED_SECRET: secret,
    HEARTH_TURN_TTL_SECONDS: '1800'
  }, 42, now);
  const turn = servers[1];
  const username = String(Math.floor(now / 1000) + 1800) + ':42';
  assert.deepEqual(turn.urls, [
    'turn:relay.example.test:3478?transport=udp',
    'turn:relay.example.test:3478?transport=tcp'
  ]);
  assert.equal(turn.username, username);
  assert.equal(turn.credential, createHmac('sha1', secret).update(username).digest('base64'));
});

test('TURN credentials are not issued without an authenticated user and shared secret', () => {
  const urls = 'turn:relay.example.test:3478?transport=udp';
  assert.equal(buildIceServers({ HEARTH_TURN_URL: urls, HEARTH_TURN_SHARED_SECRET: 'secret' }).length, 1);
  assert.equal(buildIceServers({ HEARTH_TURN_URL: urls }, 42).length, 1);
});

test('TURN credential lifetime is clamped and invalid URLs are ignored', () => {
  const servers = buildIceServers({
    HEARTH_TURN_URL: 'turn:relay.example.test:3478?transport=udp,https://invalid.test',
    HEARTH_TURN_SHARED_SECRET: 'secret',
    HEARTH_TURN_TTL_SECONDS: '999999'
  }, 5, 1_700_000_000_000);
  assert.equal(servers.length, 2);
  assert.equal(servers[1].username, String(Math.floor(1_700_000_000_000 / 1000) + 3600) + ':5');
});
