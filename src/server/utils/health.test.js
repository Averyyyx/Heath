'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHealthHandlers } = require('./health');

function response() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; }
  };
}

test('liveness reports a running process without depending on external stores', () => {
  const handlers = createHealthHandlers({
    db: { prepare() { throw new Error('not used'); } },
    useSQLiteSession: false
  });
  const res = response();
  handlers.liveness({}, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { status: 'ok' });
});

test('readiness requires both the database and hosted Redis session store', () => {
  const handlers = createHealthHandlers({
    db: { prepare() { return { get: () => ({ ok: 1 }) }; } },
    redisClient: { isReady: false },
    useSQLiteSession: false
  });
  const res = response();
  handlers.readiness({}, res);
  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.body.checks, { database: true, sessionStore: false, shuttingDown: false });
});

test('readiness succeeds when database and shared session store are ready', () => {
  const handlers = createHealthHandlers({
    db: { prepare() { return { get: () => ({ ok: 1 }) }; } },
    redisClient: { isReady: true },
    useSQLiteSession: false
  });
  const res = response();
  handlers.readiness({}, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.status, 'ready');
});

test('readiness reports database failures without exposing the underlying error', () => {
  const handlers = createHealthHandlers({
    db: { prepare() { throw new Error('private database details'); } },
    redisClient: { isReady: true },
    useSQLiteSession: false,
    logger: { error() {} }
  });
  const res = response();
  handlers.readiness({}, res);
  assert.equal(res.statusCode, 503);
  assert.equal(JSON.stringify(res.body).includes('private database details'), false);
});

test('shutdown removes the instance from readiness and liveness', () => {
  let shuttingDown = true;
  const handlers = createHealthHandlers({
    db: { prepare() { return { get: () => ({ ok: 1 }) }; } },
    useSQLiteSession: true,
    isShuttingDown: () => shuttingDown
  });
  const live = response();
  const ready = response();
  handlers.liveness({}, live);
  handlers.readiness({}, ready);
  assert.equal(live.statusCode, 503);
  assert.equal(ready.statusCode, 503);
  assert.equal(ready.body.checks.shuttingDown, true);
});
