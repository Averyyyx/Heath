'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { applyServerUpsert } = require('../src/renderer/src/lib/workspace-state');

function setter(state, key) {
  return (next) => { state[key] = typeof next === 'function' ? next(state[key]) : next; };
}

test('server upsert removes tabs and pins for channels that are no longer available', () => {
  const state = {
    servers: [{ id: 7, name: 'Old name', channels: [] }],
    tabs: [
      { id: 'channel:11', serverId: 7, channelId: 11 },
      { id: 'channel:12', serverId: 7, channelId: 12 },
      { id: 'home', kind: 'home' }
    ],
    pins: [
      { id: 'pin:11', serverId: 7, channelId: 11 },
      { id: 'pin:12', serverId: 7, channelId: 12 }
    ],
    activeTabId: 'channel:12'
  };
  const server = { id: 7, name: 'Updated name', channels: [{ id: 11 }] };
  applyServerUpsert(server, state.tabs, setter(state, 'servers'), setter(state, 'tabs'), setter(state, 'pins'), setter(state, 'activeTabId'));

  assert.equal(state.servers[0].name, 'Updated name');
  assert.deepEqual(state.tabs.map((tab) => tab.id), ['channel:11', 'home']);
  assert.deepEqual(state.pins.map((pin) => pin.channelId), [11]);
  assert.equal(state.activeTabId, 'home');
});
