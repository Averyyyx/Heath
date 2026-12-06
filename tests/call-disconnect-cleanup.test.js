'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'renderer', 'src', 'features', 'messenger', 'useMessengerCallSocketEvents.ts'),
  'utf8'
);

test('signaling disconnect ends local call media without emitting into a dead socket', () => {
  const handler = source.match(/const onSocketDisconnect = \(\) => \{([\s\S]*?)\n\};/);
  assert.ok(handler);
  assert.match(handler[1], /if \(callStateRef\.current\) endCall\(false\)/);
  assert.doesNotMatch(handler[1], /socket\.emit\(['"]call:end/);
});

test('signaling disconnect clears an incoming call and pending signal', () => {
  const handler = source.match(/const onSocketDisconnect = \(\) => \{([\s\S]*?)\n\};/);
  assert.ok(handler);
  assert.match(handler[1], /setIncomingCall\(null\)/);
  assert.match(handler[1], /pendingIncomingSignalRef\.current = null/);
  assert.match(handler[1], /onIncomingCallHandled\?\.\(\)/);
});

test('call disconnect listener is removed with the other call listeners', () => {
  assert.match(source, /socket\.on\('disconnect', onSocketDisconnect\)/);
  assert.match(source, /socket\.off\('disconnect', onSocketDisconnect\)/);
});
