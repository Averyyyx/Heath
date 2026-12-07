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
