'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnsureDeveloper } = require('./developer');

function invoke(account) {
  const middleware = createEnsureDeveloper({ get: () => account });
  const result = { status: 200, payload: null, next: false };
  middleware({ user: { id: 7 } }, {
    status(code) { result.status = code; return this; },
    json(payload) { result.payload = payload; return this; }
  }, () => { result.next = true; });
  return result;
}

test('developer authorization reads the protected flag from the database', () => {
  assert.equal(invoke({ id: 7, is_developer: 1 }).next, true);
  assert.equal(invoke({ id: 7, is_developer: 0 }).status, 403);
  assert.equal(invoke(null).status, 403);
});
