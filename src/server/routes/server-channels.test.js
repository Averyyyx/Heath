'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { register } = require('./server-channels');

function setup() {
  const routes = new Map();
  const app = new Proxy({}, {
    get: (_target, method) => (path, ...handlers) => routes.set(`${String(method).toUpperCase()} ${path}`, handlers)
  });
  register({
    PERMISSIONS: {}, app,
    broadcastServerUpdate() {},
    deleteChannelData() { return []; },
    deleteOverride() {},
    ensureAuthenticated(_req, _res, next) { next(); },
    ensurePermission() {},
    insertChannelWithSettings: { run() {} },
    ensureServerMembership() {},
    friendActionLimiter(_req, _res, next) { next(); },
    getChannelRoom() { return ''; },
    hasPermission() { return false; },
    io: { to() { return { emit() {} }; } },
    listChannelsForServer: { all() { return []; } },
    path: { join() { return ''; } },
    removeFileSafe: async () => {},
    reorderChannels() {},
    selectChannelById: { get() { return null; } },
    selectRoleById: { get() { return null; } },
    selectServerById: { get() { return null; } },
    selectServerMember: { get() { return null; } },
    updateChannelSettings: { run() {} },
    serializeChannel() {},
    serializeServerEntity() {},
    selectMemberRoles: { all() { return []; } },
    selectDefaultRole: { get() { return null; } },
    upsertOverride: { run() {} },
    uploadsDir: ''
  });
  return routes;
}

function invokeCreate(handler, serverId) {
  const result = { status: 200, payload: null };
  handler({ params: { serverId }, body: { name: 'general' }, user: { id: 8 } }, {
    status(code) { result.status = code; return this; },
    json(payload) { result.payload = payload; return this; }
  });
  return result;
}

test('channel creation rejects non-integer and non-positive server ids', () => {
  const handler = setup().get('POST /api/servers/:serverId/channels').at(-1);
  for (const serverId of ['1.5', '-1', '0']) {
    assert.equal(invokeCreate(handler, serverId).status, 400, `server id ${serverId}`);
  }
});
