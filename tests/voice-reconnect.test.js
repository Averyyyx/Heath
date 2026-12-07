'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const componentsDir = path.join(__dirname, '..', 'src', 'renderer', 'src', 'components');
// The reconnect logic lives in voice-reconnect.ts; VoiceRoom.tsx wires it to the room.
const source = fs.readFileSync(path.join(componentsDir, 'voice-reconnect.ts'), 'utf8');
const room = fs.readFileSync(path.join(componentsDir, 'VoiceRoom.tsx'), 'utf8');

test('voice channel disconnect tears down stale peer connections without leaving the room', () => {
  assert.match(source, /const onSocketDisconnect = \(\) => \{[\s\S]*?connectionVersion \+= 1;[\s\S]*?peers\.current\.forEach\(\(peer\) => \{[\s\S]*?peer\.destroy\(\);[\s\S]*?setRemoteStreams\(\{\}\);/);
  assert.doesNotMatch(source, /const onSocketDisconnect = \(\) => \{[\s\S]{0,500}voice\/leave/);
});

test('voice channel reconnect restores the authenticated server session before joining the socket room', () => {
  const reconnect = source.match(/const onSocketConnect = \(\) => \{([\s\S]*?)\n  \};/);
  assert.ok(reconnect);
  assert.match(reconnect[1], /reconnectInFlightRef\.current/);
  assert.match(reconnect[1], /apiFetch\([\s\S]*?\/voice\/join/);
  assert.match(reconnect[1], /if \(isDisposed\(\) \|\| !joinedRef\.current \|\| !socket\.connected\) return/);
  assert.ok(reconnect[1].indexOf('if (!response.ok)') < reconnect[1].indexOf("socket.emit('channel:join'"));
});

test('voice reconnect mutes local capture until the restored permissions are known', () => {
  assert.match(source, /localRef\.current\?\.getAudioTracks\(\)\.forEach\(\(track\) => \{ track\.enabled = false; \}\)/);
  assert.match(source, /track\.enabled = !micMuted && localCanSpeak/);
});

test('voice reconnect listeners are removed when the room unmounts', () => {
  assert.match(source, /socket\.on\('disconnect', onSocketDisconnect\)/);
  assert.match(source, /socket\.on\('connect', onSocketConnect\)/);
  assert.match(source, /socket\.off\('disconnect', onSocketDisconnect\)/);
  assert.match(source, /socket\.off\('connect', onSocketConnect\)/);
  assert.match(room, /const detachReconnect = attachVoiceReconnect\(/);
  assert.match(room, /detachReconnect\(\);/);
});

test('a reconnect racing with another disconnect schedules one fresh restore attempt', () => {
  assert.match(source, /const attemptVersion = connectionVersion/);
  assert.match(source, /socket\.connected && attemptVersion !== connectionVersion\) onSocketConnect\(\)/);
});
