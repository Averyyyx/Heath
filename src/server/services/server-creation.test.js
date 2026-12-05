'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createServerCreationService } = require('./server-creation');

function setup() {
  const calls = [];
  let nextId = 100;
  const service = createServerCreationService({
    db: { transaction: (callback) => callback },
    PERMISSIONS: { ADMIN: 1024, VIEW_CHANNEL: 1, SEND_MESSAGES: 2, CONNECT_VOICE: 4, SPEAK_VOICE: 8, STREAM: 16 },
    insertServer: { run: (...args) => { calls.push(['server', ...args]); return { lastInsertRowid: 42 }; } },
    insertServerMember: { run: (...args) => calls.push(['member', ...args]) },
    insertRole: { run: (...args) => calls.push(['role', ...args]) },
    insertChannel: { run: (...args) => { calls.push(['channel', ...args]); return { lastInsertRowid: nextId++ }; } },
    insertServerSettings: { run: (...args) => calls.push(['settings', ...args]) },
    updateServerSettings: { run: (...args) => calls.push(['settings-update', ...args]) }
  });
  return { service, calls };
}

test('community template creates owner roles, default channels, voice and initial settings atomically', () => {
  const { service, calls } = setup();
  assert.equal(service.createServer(7, {
    name: 'Hearth Community', description: 'A place to build', template: 'community',
    icon: 'https://example.com/icon.png', banner_url: 'https://example.com/banner.png',
    default_notifications: 'mentions', verification_level: 'medium', include_voice_channel: true
  }), 42);
  assert.deepEqual(calls[0], ['server', 7, 'Hearth Community', 'https://example.com/icon.png', 'A place to build']);
  assert.equal(calls.filter((call) => call[0] === 'channel').length, 3);
  assert.deepEqual(calls.at(-1), ['settings-update', 'mentions', 'medium', 100, 'https://example.com/banner.png', '', 42]);
});

test('blank template can omit the default voice channel', () => {
  const { service, calls } = setup();
  service.createServer(7, { name: 'Blank Space', template: 'blank', include_voice_channel: false });
  assert.equal(calls.filter((call) => call[0] === 'channel').length, 1);
});

test('server creation rejects invalid URLs, options and field types before writing', () => {
  const { service, calls } = setup();
  assert.throws(() => service.createServer(7, { name: 'Valid Name', icon: 'javascript:alert(1)' }), { statusCode: 400 });
  assert.throws(() => service.createServer(7, { name: 'Valid Name', template: 'unknown' }), { statusCode: 400 });
  assert.throws(() => service.createServer(7, { name: 123 }), { statusCode: 400 });
  assert.equal(calls.length, 0);
});
