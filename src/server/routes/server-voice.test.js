'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { register } = require('./server-voice');

function setup(options = {}) {
  const routes = new Map();
  const calls = [];
  const participants = [{ user_id: 7 }];
  const channel = { id: 12, type: 'voice', user_limit: options.userLimit ?? 0 };
  const permissions = options.permissions ?? 7;
  const app = new Proxy({}, { get: (_target, method) => (path, ...handlers) => routes.set(`${String(method).toUpperCase()} ${path}`, handlers) });
  const context = {
    PERMISSIONS: { VIEW_CHANNEL: 1, CONNECT_VOICE: 2, SPEAK_VOICE: 4, STREAM: 8 },
    app, ensureAuthenticated: () => {}, ensureChannelAccess: () => ({ channel, permissions }),
    hasPermission: (value, flag) => (value & flag) === flag,
    selectVoiceSessionByUser: { get: () => options.currentSession || null },
    selectVoiceSessionByChannelAndUser: { get: () => options.channelSession ?? options.currentSession ?? null },
    countVoiceParticipants: { get: () => ({ count: options.participantCount ?? 0 }) },
    upsertVoiceSession: { run: (...args) => calls.push(['join', ...args]) },
    updateVoiceSessionState: { run: (...args) => calls.push(['state', ...args]) },
    deleteVoiceSession: { run: (...args) => calls.push(['leave', ...args]) },
    listVoiceParticipants: () => participants,
    broadcastVoiceState: (id) => calls.push(['broadcast', id]),
    getChannelRoom: (id) => `channel:${id}`,
    io: { to: (room) => ({ emit: (event, payload) => calls.push(['emit', room, event, payload]) }) }
  };
  register(context);
  return { routes, calls, context };
}

function invoke(chain, params = { serverId: '3', channelId: '12' }, body = undefined) {
  const result = { status: 200, payload: null };
  chain.at(-1)({ params, body, user: { id: 7 } }, {
    status(code) { result.status = code; return this; },
    json(payload) { result.payload = payload; return this; }
  });
  return result;
}

test('voice routes reject unsafe identifiers', () => {
  const { routes } = setup();
  const key = 'GET /api/servers/:serverId/channels/:channelId/voice';
  assert.equal(invoke(routes.get(key), { serverId: '3.5', channelId: '12' }).status, 400);
  assert.equal(invoke(routes.get(key), { serverId: '3', channelId: '9007199254740992' }).status, 400);
});

test('voice join rejects malformed boolean state', () => {
  const { routes } = setup();
  const key = 'POST /api/servers/:serverId/channels/:channelId/voice/join';
  assert.equal(invoke(routes.get(key), undefined, { muted: 'false' }).status, 400);
  assert.equal(invoke(routes.get(key), undefined, null).status, 400);
});

test('voice join respects permissions and a positive channel capacity', () => {
  const key = 'POST /api/servers/:serverId/channels/:channelId/voice/join';
  assert.equal(invoke(setup({ permissions: 1 }).routes.get(key), undefined, {}).status, 403);
  assert.equal(invoke(setup({ permissions: 2 }).routes.get(key), undefined, {}).status, 403);
  assert.equal(invoke(setup({ userLimit: 2, participantCount: 2 }).routes.get(key), undefined, {}).status, 409);
});

test('voice join allows zero-limit channels and forces mute when speaking is unavailable', () => {
  const { routes, calls } = setup({ userLimit: 0, permissions: 3 });
  const result = invoke(routes.get('POST /api/servers/:serverId/channels/:channelId/voice/join'), undefined, { muted: false, deafened: true });
  assert.equal(result.status, 200);
  assert.deepEqual(calls.find((call) => call[0] === 'join'), ['join', 3, 12, 7, 1, 1]);
});

test('voice state updates preserve omitted values', () => {
  const { routes, calls } = setup({ currentSession: { channel_id: 12, muted: 1, deafened: 0 } });
  const result = invoke(routes.get('PATCH /api/servers/:serverId/channels/:channelId/voice/state'), undefined, { deafened: true });
  assert.equal(result.status, 200);
  assert.deepEqual(calls.find((call) => call[0] === 'state'), ['state', 1, 1, 12, 7]);
});

test('voice state forces mute after permission revocation but rejects an explicit unmute', () => {
  const key = 'PATCH /api/servers/:serverId/channels/:channelId/voice/state';
  const revoked = setup({ currentSession: { channel_id: 12, muted: 0, deafened: 0 }, permissions: 3 });
  assert.equal(invoke(revoked.routes.get(key), undefined, { deafened: true }).status, 200);
  assert.deepEqual(revoked.calls.find((call) => call[0] === 'state'), ['state', 1, 1, 12, 7]);
  const unmute = setup({ currentSession: { channel_id: 12, muted: 1, deafened: 0 }, permissions: 3 });
  assert.equal(invoke(unmute.routes.get(key), undefined, { muted: false }).status, 403);
});

test('voice state rejects empty updates and users without a session', () => {
  const key = 'PATCH /api/servers/:serverId/channels/:channelId/voice/state';
  const { routes } = setup();
  assert.equal(invoke(routes.get(key), undefined, {}).status, 400);
  assert.equal(invoke(routes.get(key), undefined, { muted: true }).status, 409);
});

test('voice state rejects users without channel visibility even if connect is granted', () => {
  const key = 'PATCH /api/servers/:serverId/channels/:channelId/voice/state';
  const { routes } = setup({ permissions: 2, currentSession: { channel_id: 12, muted: 0, deafened: 0 } });
  assert.equal(invoke(routes.get(key), undefined, { muted: true }).status, 403);
});

test('leaving a voice channel is idempotent and broadcasts real departures', () => {
  const key = 'POST /api/servers/:serverId/channels/:channelId/voice/leave';
  const absent = setup();
  assert.equal(invoke(absent.routes.get(key), undefined, {}).status, 200);
  assert.equal(absent.calls.some((call) => call[0] === 'leave'), false);
  const joined = setup({ currentSession: { channel_id: 12, muted: 0, deafened: 0 } });
  assert.equal(invoke(joined.routes.get(key), undefined, {}).status, 200);
  assert.deepEqual(joined.calls.find((call) => call[0] === 'leave'), ['leave', 12, 7]);
  assert.equal(joined.calls.some((call) => call[0] === 'emit' && call[2] === 'voice:left'), true);
});
