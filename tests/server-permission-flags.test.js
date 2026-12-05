'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const serverSource = fs.readFileSync(path.join(root, 'src/server/db/queries.js'), 'utf8');
const rendererSource = fs.readFileSync(path.join(root, 'src/renderer/src/lib/server-permission-flags.ts'), 'utf8');

test('role editor exposes every permission bit defined by the server', () => {
  const serverBlock = serverSource.match(/const PERMISSIONS = \{([\s\S]*?)\n  \};/);
  assert.ok(serverBlock, 'server permission definitions must be present');

  const serverBits = [...serverBlock[1].matchAll(/([A-Z_]+): 1 << (\d+)/g)]
    .map((match) => Number(match[2]));
  const rendererBits = [...rendererSource.matchAll(/label: '[^']+', value: 1 << (\d+)/g)]
    .map((match) => Number(match[1]));

  assert.equal(new Set(rendererBits).size, rendererBits.length, 'renderer permission bits must be unique');
  assert.deepEqual([...rendererBits].sort((a, b) => a - b), [...serverBits].sort((a, b) => a - b));
});
