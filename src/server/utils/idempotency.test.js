'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { beginIdempotencyRequest, completeIdempotencyRequest, releaseIdempotencyRequest } = require('./idempotency');

function setup() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE request_idempotency (
    user_id INTEGER NOT NULL, scope TEXT NOT NULL, request_id TEXT NOT NULL,
    status_code INTEGER, response_json TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, scope, request_id)
  )`);
  return db;
}

test('idempotency is opt-in for older clients and validates request IDs', () => {
  const db = setup();
  assert.equal(beginIdempotencyRequest(db, 1, 'server.create', undefined).kind, 'disabled');
  assert.equal(beginIdempotencyRequest(db, 1, 'server.create', 'short').kind, 'invalid');
  db.close();
});

test('a completed create request replays the original status and response', () => {
  const db = setup();
  const claim = beginIdempotencyRequest(db, 7, 'server.create', 'client-request-0001');
  assert.equal(claim.kind, 'new');
  completeIdempotencyRequest(db, claim, 201, { server: { id: 44, name: 'Hearth' } });
  const replay = beginIdempotencyRequest(db, 7, 'server.create', 'client-request-0001');
  assert.equal(replay.kind, 'replay');
  assert.equal(replay.statusCode, 201);
  assert.deepEqual(replay.payload, { server: { id: 44, name: 'Hearth' } });
  db.close();
});

test('a concurrent duplicate cannot create while the first request is pending', () => {
  const db = setup();
  const first = beginIdempotencyRequest(db, 7, 'server.create', 'client-request-0002');
  const second = beginIdempotencyRequest(db, 7, 'server.create', 'client-request-0002');
  assert.equal(first.kind, 'new');
  assert.equal(second.kind, 'pending');
  releaseIdempotencyRequest(db, first);
  assert.equal(beginIdempotencyRequest(db, 7, 'server.create', 'client-request-0002').kind, 'new');
  db.close();
});

test('idempotency keys are isolated by user and operation scope', () => {
  const db = setup();
  const first = beginIdempotencyRequest(db, 7, 'server.create', 'client-request-0003');
  completeIdempotencyRequest(db, first, 201, { id: 1 });
  assert.equal(beginIdempotencyRequest(db, 8, 'server.create', 'client-request-0003').kind, 'new');
  assert.equal(beginIdempotencyRequest(db, 7, 'channel.create:3', 'client-request-0003').kind, 'new');
  db.close();
});
