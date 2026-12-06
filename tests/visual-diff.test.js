'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  applyComparisonMasks, IGNORED_REGIONS, MAX_CHANGED_PERCENT, PIXEL_THRESHOLD
} = require('../scripts/visual-diff');

test('caller and recipient call screenshots keep their own visual masks', () => {
  const callerMask = IGNORED_REGIONS['call-after-accept-a.png'];
  const recipientMask = IGNORED_REGIONS['call-after-accept-b.png'];
  assert.ok(Array.isArray(callerMask));
  assert.ok(Array.isArray(recipientMask));
  assert.notDeepEqual(callerMask, recipientMask);
});

test('comparison masks normalize only pixels inside the configured rectangles', () => {
  const width = 200;
  const height = 50;
  const baseline = { width, height, data: new Uint8Array(width * height * 4).fill(255) };
  const current = { width, height, data: new Uint8Array(width * height * 4).fill(0) };

  applyComparisonMasks(baseline, current, 'call-after-accept-a.png');

  const maskedPixel = 0;
  assert.deepEqual([...baseline.data.slice(maskedPixel, maskedPixel + 4)], [0, 0, 0, 255]);
  assert.deepEqual([...current.data.slice(maskedPixel, maskedPixel + 4)], [0, 0, 0, 255]);

  const unmaskedPixel = (49 * width + 10) * 4;
  assert.deepEqual([...baseline.data.slice(unmaskedPixel, unmaskedPixel + 4)], [255, 255, 255, 255]);
  assert.deepEqual([...current.data.slice(unmaskedPixel, unmaskedPixel + 4)], [0, 0, 0, 0]);
});

test('visual comparison keeps a strict pixel-difference budget', () => {
  assert.equal(MAX_CHANGED_PERCENT, 0.5);
  assert.equal(PIXEL_THRESHOLD, 0.1);
});
