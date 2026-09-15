import { test } from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/index.js';
import { EventEmitter } from 'node:events';

function createMockReqRes(options) {
  const req = new EventEmitter();
  req.url = options.url || '/api/state';
  req.method = options.method || 'GET';
  req.headers = options.headers || { host: 'localhost:3000' };

  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    setHeader(key, value) {
      this.headers[key.toLowerCase()] = value;
      return this;
    },
    send(data) {
      this.body = data;
      this.finish();
      return this;
    },
    json(data) {
      this.setHeader('content-type', 'application/json');
      this.body = Buffer.from(JSON.stringify(data));
      this.finish();
      return this;
    },
    finish() {
      if (this.resolvePromise) this.resolvePromise();
    },
  };

  const promise = new Promise(resolve => {
    res.resolvePromise = resolve;
  });

  return { req, res, promise };
}

test('Vercel serverless function api/index.js handles state request correctly', async () => {
  const { req, res, promise } = createMockReqRes({
    url: '/api/state',
    method: 'GET',
    headers: { host: 'localhost:3000', 'x-user-id': 'vercel-test-user' },
  });

  // Call handler
  const handlerPromise = handler(req, res);
  // Emit end on req since it has no body
  req.emit('end');

  await Promise.all([handlerPromise, promise]);

  assert.equal(res.statusCode, 200);
  const data = JSON.parse(res.body.toString('utf8'));
  assert(Array.isArray(data.items));
  assert(typeof data.count === 'number');
  assert(typeof data.revision === 'number');
  assert(Array.isArray(data.history));
});

test('Vercel serverless function handles POST request with body correctly', async () => {
  // First fetch state to get revision
  const stateCall = createMockReqRes({
    url: '/api/state',
    method: 'GET',
    headers: { host: 'localhost:3000', 'x-user-id': 'post-test-user' },
  });
  await Promise.all([handler(stateCall.req, stateCall.res), stateCall.promise]);
  const initial = JSON.parse(stateCall.res.body.toString('utf8'));

  // Configure new items
  const postCall = createMockReqRes({
    url: '/api/configure',
    method: 'POST',
    headers: { host: 'localhost:3000', 'x-user-id': 'post-test-user', 'content-type': 'application/json' },
  });
  postCall.req.body = { items: ['Kupon 1', 'Kupon 2', 'Kupon 3'], count: 2, revision: initial.revision };

  await Promise.all([handler(postCall.req, postCall.res), postCall.promise]);

  assert.equal(postCall.res.statusCode, 200);
  const updated = JSON.parse(postCall.res.body.toString('utf8'));
  assert.deepEqual(updated.items, ['Kupon 1', 'Kupon 2', 'Kupon 3']);
  assert.equal(updated.count, 2);
  assert.equal(updated.revision, initial.revision + 1);
});
