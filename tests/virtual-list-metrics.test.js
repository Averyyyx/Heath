'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const metricsPromise = import('../src/renderer/src/lib/virtual-list-metrics.mjs');

test('builds cumulative offsets using estimates and measured variable heights', async () => {
  const { buildVirtualOffsets } = await metricsPromise;
  const items = [{ id: 1 }, { id: 2 }, { id: 3 }];
  const offsets = buildVirtualOffsets(items, (item) => item.id, new Map([['2', 180]]), 100, 2);
  assert.deepEqual(offsets, [0, 102, 284, 386]);
});

test('finds the row at an offset using binary search', async () => {
  const { findVirtualIndex } = await metricsPromise;
  const offsets = [0, 102, 284, 386];
  assert.equal(findVirtualIndex(offsets, 0), 0);
  assert.equal(findVirtualIndex(offsets, 101), 0);
  assert.equal(findVirtualIndex(offsets, 102), 1);
  assert.equal(findVirtualIndex(offsets, 285), 2);
  assert.equal(findVirtualIndex(offsets, 999), 2);
});

test('handles an empty virtual list', async () => {
  const { buildVirtualOffsets, findVirtualIndex } = await metricsPromise;
  assert.deepEqual(buildVirtualOffsets([], (item) => item.id, new Map(), 100, 2), [0]);
  assert.equal(findVirtualIndex([0], 500), 0);
});
