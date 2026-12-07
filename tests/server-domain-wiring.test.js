'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// The unit tests build their own dependency objects, so a name that the domain
// service destructures but index.js never passes only fails at runtime.
test('the server domain service receives every dependency it destructures', () => {
  const root = path.join(__dirname, '..', 'src', 'server');
  const service = fs.readFileSync(path.join(root, 'services', 'server-domain.js'), 'utf8');
  const index = fs.readFileSync(path.join(root, 'index.js'), 'utf8');
  const destructured = service.match(/createServerDomainServices\(dependencies\) \{\s*const \{([\s\S]*?)\} = dependencies;/);
  assert.ok(destructured, 'server-domain.js destructures its dependencies');
  const required = destructured[1].split(',').map((name) => name.trim()).filter(Boolean);
  const call = index.match(/\} = createServerDomainServices\(\{([\s\S]*?)\n\}\);/);
  assert.ok(call, 'index.js calls createServerDomainServices');
  const provided = new Set(call[1].split(/[,\s]+/).filter(Boolean));
  const missing = required.filter((name) => name !== 'server' && !provided.has(name));
  assert.deepEqual(missing, [], 'missing dependencies: ' + missing.join(', '));
});
