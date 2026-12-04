'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { check } = require('../scripts/check-structure');

const sizes = { 'src/server/routes/small.js': 100, 'src/server/routes/big.js': 500, 'src/server/routes/legacy.js': 700 };
const files = Object.keys(sizes);
const lineCount = (file) => sizes[file];

test('a file within its limit passes', () => {
  assert.deepEqual(check({ files: ['src/server/routes/small.js'], allowlist: {}, lineCount }), []);
});

test('a file over its limit that is not in the allowlist fails', () => {
  const problems = check({ files: ['src/server/routes/big.js'], allowlist: {}, lineCount });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /big\.js: 500 lines, limit 400/);
});

test('an allowlisted file that grew fails, and one that shrank below the limit must leave the list', () => {
  const grew = check({ files, allowlist: { 'src/server/routes/legacy.js': 650, 'src/server/routes/big.js': 500 }, lineCount });
  assert.equal(grew.length, 1);
  assert.match(grew[0], /legacy\.js: grew to 700/);
  const shrank = check({ files: ['src/server/routes/small.js'], allowlist: { 'src/server/routes/small.js': 900 }, lineCount });
  assert.match(shrank[0], /Remove it from scripts\/structure-allowlist\.json/);
});
