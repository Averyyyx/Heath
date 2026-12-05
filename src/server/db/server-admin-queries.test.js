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
  assert.ok(prepared.some((sql) => /CASE WHEN LOWER\(email\) = LOWER\(\?\) THEN 1 ELSE 0 END/.test(sql)));
  const userList = prepared.find((sql) => /SELECT u\.id, u\.username, u\.display_name, u\.email, u\.is_developer, u\.created_at/.test(sql));
  assert.ok(userList, 'the admin user list selects only dashboard-safe fields');
  assert.doesNotMatch(userList, /password_hash|twofa_secret/);
});
