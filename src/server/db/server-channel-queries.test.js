'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createServerChannelQueries } = require('./server-channel-queries');

function setup() {
  const calls = [];
  const db = {
    prepare(sql) {
      return {
        run: (...args) => { calls.push({ sql, args }); return { lastInsertRowid: 21 }; },
        all: (...args) => { calls.push({ sql, args }); return [{ path: 'uploads/channel-file.bin' }]; }
      };
    },
    transaction(callback) {
      return (...args) => {
        calls.push({ transaction: 'begin' });
        const result = callback(...args);
        calls.push({ transaction: 'commit' });
        return result;
      };
    }
  };
  return { queries: createServerChannelQueries(db), calls };
}

test('channel creation persists all channel-specific defaults and settings', () => {
  const { queries, calls } = setup();
  queries.insertChannelWithSettings.run(3, 'voice', 'voice-room', '', 2, null, 0, 0, 96000, 0, 'Forest Bloom');
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /category_id, slow_mode_seconds, is_nsfw, bitrate, user_limit, soundscape/);
  assert.deepEqual(calls[0].args, [3, 'voice', 'voice-room', '', 2, null, 0, 0, 96000, 0, 'Forest Bloom']);
});

test('channel ordering runs all position updates in one transaction', () => {
  const { queries, calls } = setup();
  queries.reorderChannels(3, [8, 7]);
  assert.equal(calls[0].transaction, 'begin');
  assert.deepEqual(calls.filter((call) => call.sql && call.sql.includes('UPDATE channels SET position')).map((call) => call.args), [
    [0, 8, 3], [1, 7, 3]
  ]);
  assert.equal(calls.at(-1).transaction, 'commit');
});

test('channel deletion cleans related records atomically and returns attachment paths', () => {
  const { queries, calls } = setup();
  const attachments = queries.deleteChannelData(7, 3);
  assert.deepEqual(attachments, [{ path: 'uploads/channel-file.bin' }]);
  assert.equal(calls[0].transaction, 'begin');
  assert.equal(calls.some((call) => call.sql && call.sql.includes('DELETE FROM server_messages')), true);
  assert.equal(calls.some((call) => call.sql && call.sql.includes('DELETE FROM channel_permission_overrides')), true);
  assert.equal(calls.at(-1).transaction, 'commit');
});
