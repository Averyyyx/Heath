'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createServerReadiness } = require('../src/main/lib/server-readiness');

test('retries unsuccessful HTTP health responses before declaring the server ready', async () => {
  const timers = [];
  let requests = 0;
  const http = {
    get(_url, callback) {
      requests += 1;
      const response = new EventEmitter();
      response.statusCode = requests === 1 ? 503 : 200;
      response.resume = () => {};
      callback(response);
      const request = new EventEmitter();
      request.setTimeout = () => {};
      request.destroy = () => {};
      return request;
    }
  };
  const { waitForServer } = createServerReadiness({
    http,
    serverUrl: 'http://127.0.0.1:4000',
    getServerProcess: () => ({ killed: false, exitCode: null }),
    setTimeoutFn: (callback) => { timers.push(callback); return timers.length; }
  });

  const readiness = waitForServer(3, 10);
  assert.equal(requests, 1);
  timers.shift()();
  assert.equal(requests, 2);
  timers.shift()();
  await readiness;
});
