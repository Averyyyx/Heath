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
  assert.equal(queries.selectAdminOverview.get().total_users, 4);
  assert.deepEqual(queries.listAdminUsers.all('', '%%', '%%', '%%', 25, 0), []);
  assert.equal(queries.countAdminUsers.get('', '%%', '%%', '%%').count, 4);
  assert.deepEqual(queries.listAdminServers.all('dev', '%dev%', '%dev%', '%dev%', 25, 0), []);
  assert.equal(queries.countAdminServers.get('dev', '%dev%', '%dev%', '%dev%').count, 4);
  const userList = prepared.find((sql) => /SELECT u\.id, u\.username, u\.display_name, u\.email, u\.is_developer, u\.badges, u\.created_at/.test(sql));
  assert.ok(userList, 'the admin user list selects only dashboard-safe fields');
  assert.doesNotMatch(userList, /password_hash|twofa_secret/);
  const serverList = prepared.find((sql) => /SELECT s\.id, s\.name, s\.description, s\.created_at, s\.owner_id/.test(sql));
  assert.ok(serverList, 'the developer inventory selects server and owner summary fields');
  assert.match(serverList, /member_count/);
});
