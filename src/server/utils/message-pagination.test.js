'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseMessagePage } = require('./message-pagination');

test('uses the direct-message defaults and a bounded limit', () => {
  assert.deepEqual(parseMessagePage({}, { defaultLimit: 40, maxLimit: 100 }), {
    limit: 40, beforeId: null, offset: 0
  });
  assert.equal(parseMessagePage({ limit: '1000' }, { defaultLimit: 40, maxLimit: 100 }).limit, 100);
  assert.equal(parseMessagePage({ limit: '-1' }, { defaultLimit: 40, maxLimit: 100 }).limit, 40);
});

test('accepts a positive message cursor and disables offset pagination', () => {
  assert.deepEqual(parseMessagePage({ beforeId: '512', offset: '200' }, { defaultLimit: 40, maxLimit: 100 }), {
    limit: 40, beforeId: 512, offset: 0
  });
});

test('rejects invalid cursors rather than silently loading the wrong page', () => {
  for (const beforeId of ['', '0', '-1', '1.5', 'Infinity', '9007199254740992']) {
    assert.ok(parseMessagePage({ beforeId }, { defaultLimit: 40, maxLimit: 100 }).error);
  }
});

test('keeps bounded legacy offset pagination for existing clients', () => {
  assert.deepEqual(parseMessagePage({ offset: '80' }, { defaultLimit: 50, maxLimit: 200 }), {
    limit: 50, beforeId: null, offset: 80
  });
  assert.equal(parseMessagePage({ offset: '999999999' }, { defaultLimit: 50, maxLimit: 200 }).offset, 10000000);
});
