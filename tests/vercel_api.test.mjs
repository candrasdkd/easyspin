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
    headers: { host: 'localhost:3000' },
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
    headers: { host: 'localhost:3000' },
  });
  await Promise.all([handler(stateCall.req, stateCall.res), stateCall.promise]);
  const initial = JSON.parse(stateCall.res.body.toString('utf8'));
  const cookie = stateCall.res.headers['set-cookie'].split(';')[0];

  // Configure new items
  const postCall = createMockReqRes({
    url: '/api/configure',
    method: 'POST',
    headers: { host: 'localhost:3000', cookie, 'content-type': 'application/json' },
  });
  postCall.req.body = { items: ['Kupon 1', 'Kupon 2', 'Kupon 3'], count: 2, revision: initial.revision };

  await Promise.all([handler(postCall.req, postCall.res), postCall.promise]);

  assert.equal(postCall.res.statusCode, 200);
  const updated = JSON.parse(postCall.res.body.toString('utf8'));
  assert.deepEqual(updated.items, ['Kupon 1', 'Kupon 2', 'Kupon 3']);
  assert.equal(updated.count, 2);
  assert.equal(updated.revision, initial.revision + 1);
});

test('each browser gets its own wheel and identity headers cannot be spoofed', async () => {
  const send = async (headers, body) => {
    const { req, res, promise } = createMockReqRes({
      url: body ? '/api/configure' : '/api/state',
      method: body ? 'POST' : 'GET',
      headers: { host: 'wheel.test', ...headers },
    });
    req.body = body;
    await Promise.all([handler(req, res), promise]);
    return { status: res.statusCode, setCookie: res.headers['set-cookie'], data: JSON.parse(res.body.toString('utf8')) };
  };

  const first = await send({});
  assert.match(first.setCookie, /HttpOnly; SameSite=Lax; Secure$/);
  const cookie = first.setCookie.split(';')[0];
  const session = cookie.split('=')[1];
  assert.equal((await send({ cookie }, { items: ['Rahasia'], revision: 0 })).status, 200);

  const returning = await send({ cookie });
  assert.deepEqual(returning.data.items, ['Rahasia']);
  assert.equal(returning.setCookie, undefined, 'known browsers keep their session');

  assert.equal((await send({})).data.items.length, 10, 'another visitor starts fresh');
  for (const name of ['oai-authenticated-user-id', 'x-user-id', 'OAI-Authenticated-User-Id']) {
    assert.equal((await send({ [name]: `web:${session}` })).data.items.length, 10, `${name} must be ignored`);
  }
  assert.equal((await send({ cookie: 'putar_session=vercel-user' })).data.items.length, 10, 'malformed sessions are replaced');
});
