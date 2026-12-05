'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createServerAdminQueries } = require('./server-admin-queries');

test('developer bootstrap and admin queries expose only dashboard-safe user fields', () => {
  const prepared = [];
  const db = { prepare: (sql) => {
    prepared.push(sql);
    return { sql, run() {}, get() { return sql.includes('AS count') ? { count: 4 } : { total_users: 4, total_servers: 2 }; }, all() { return []; } };
  } };
  const queries = createServerAdminQueries(db);
  queries.setDeveloperByEmail.run('developer@example.com');
  assert.equal(queries.selectAdminOverview.get().total_users, 4);
  assert.deepEqual(queries.listAdminUsers.all('', '%%', '%%', '%%', 25, 0), []);
  assert.equal(queries.countAdminUsers.get('', '%%', '%%', '%%').count, 4);
  assert.match(prepared[0], /CASE WHEN LOWER\(email\) = LOWER\(\?\) THEN 1 ELSE 0 END/);
  assert.match(prepared[2], /SELECT id, username, display_name, email, is_developer, created_at/);
  assert.doesNotMatch(prepared[2], /password_hash|twofa_secret/);
});
