'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseHearthDeepLink } = require('./deeplink');

test('parses valid workspace invite deep links', () => {
  const token = 'A'.repeat(43);
  assert.deepEqual(parseHearthDeepLink(`hearth://invite/${token}`), { type: 'invite', token });
});

test('rejects malformed workspace invite deep links', () => {
  assert.equal(parseHearthDeepLink('hearth://invite/short'), null);
  assert.equal(parseHearthDeepLink(`hearth://invite/${'A'.repeat(43)}/extra`), null);
  assert.equal(parseHearthDeepLink(`https://invite/${'A'.repeat(43)}`), null);
});

test('continues to parse existing direct message and channel links', () => {
  assert.deepEqual(parseHearthDeepLink('hearth://dm/42'), { type: 'dm', conversationId: 42 });
  assert.deepEqual(parseHearthDeepLink('hearth://channel/3/8'), { type: 'channel', serverId: 3, channelId: 8 });
});
