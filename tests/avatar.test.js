'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createAvatar } = require('../src/ai/avatar');

function harness(env, upstream) {
  const calls = [], out = [];
  let clock = Date.parse('2026-12-22T10:00:00Z');
  const fetchImpl = async (url, opts) => { calls.push({ url, opts }); return upstream(url, opts); };
  const json = (res, status, body) => { out.push({ status, body }); return true; };
  const api = createAvatar({ db: null, readJson: async (req) => req.body, json, fetchImpl, env, now: () => clock });
  const call = async (path, body, ip = '1.1.1.1') => { await api({ method: 'POST', body, socket: { remoteAddress: ip } }, {}, { pathname: path }); return out[out.length - 1]; };
  return { calls, call, tick: (ms) => { clock += ms; } };
}
const ok = (body) => ({ ok: true, status: 200, json: async () => body });

test('avatar off: no provider calls, client told it is disabled', async () => {
  const h = harness({ AVATAR_PROVIDER: 'off', AVATAR_API_KEY: 'k' }, async () => { throw new Error('should not call'); });
  const r = await h.call('/api/avatar/token', { persona: 'gauri' });
  assert.deepEqual(r.body, { ok: false, enabled: false }); assert.equal(h.calls.length, 0);
  const h2 = harness({ AVATAR_PROVIDER: 'simli' }, async () => { throw new Error('no key'); });
  assert.equal((await h2.call('/api/avatar/token', { persona: 'gauri' })).body.enabled, false);
});

test('only Dev and Gauri are accepted', async () => {
  const h = harness({ AVATAR_PROVIDER: 'simli', AVATAR_API_KEY: 'k' }, async () => ok({}));
  assert.equal((await h.call('/api/avatar/token', { persona: 'someone' })).status, 422);
  assert.equal(h.calls.length, 0);
});

test('first call creates the face from our own portrait, later calls get a capped short-lived token', async () => {
  const h = harness({ AVATAR_PROVIDER: 'simli', AVATAR_API_KEY: 'secret', AVATAR_MAX_MINUTES: '7' }, async (url) =>
    url.includes('/faces/trinity') ? ok({ face_id: 'face-123', message: 'queued', warnings: [] }) : ok({ session_token: 'tok', warnings: [] }));
  const first = await h.call('/api/avatar/token', { persona: 'gauri' });
  assert.equal(first.body.reason, 'face-preparing');
  await new Promise(r => setTimeout(r, 20));
  const face = h.calls.find(c => c.url.includes('/faces/trinity'));
  assert.ok(face && face.opts.headers['x-simli-api-key'] === 'secret', 'face created server-side with the key');
  const second = await h.call('/api/avatar/token', { persona: 'gauri' });
  assert.equal(second.body.ok, true); assert.equal(second.body.token, 'tok'); assert.equal(second.body.maxSeconds, 420);
  const tokenCall = h.calls.find(c => c.url.endsWith('/compose/token'));
  const sent = JSON.parse(tokenCall.opts.body);
  assert.equal(sent.faceId, 'face-123'); assert.equal(sent.maxSessionLength, 420);
  assert.ok(!JSON.stringify(second.body).includes('secret'), 'API key never sent to the browser');
});

test('daily minute budget is enforced and unused minutes come back after the call', async () => {
  const h = harness({ AVATAR_PROVIDER: 'simli', AVATAR_API_KEY: 'k', SIMLI_FACE_DEV: 'f', AVATAR_MAX_MINUTES: '10', AVATAR_DAILY_MINUTES: '15' }, async () => ok({ session_token: 't' }));
  const a = await h.call('/api/avatar/token', { persona: 'dev' }, 'a');
  assert.equal(a.body.maxSeconds, 600);
  const b = await h.call('/api/avatar/token', { persona: 'dev' }, 'b');
  assert.equal(b.body.maxSeconds, 300, 'second call gets only what is left today');
  const c = await h.call('/api/avatar/token', { persona: 'dev' }, 'c');
  assert.equal(c.body.reason, 'daily-limit');
  await h.call('/api/avatar/end', { session: a.body.session, seconds: 120 }, 'a');
  const d = await h.call('/api/avatar/token', { persona: 'dev' }, 'd');
  assert.equal(d.body.ok, true, 'minutes not used by the first call are available again');
});

test('rate limit per visitor, and a refused face falls back instead of failing the call', async () => {
  const h = harness({ AVATAR_PROVIDER: 'simli', AVATAR_API_KEY: 'k', SIMLI_FACE_GAURI: 'g', AVATAR_DAILY_MINUTES: '100000' }, async () => ok({ session_token: 't' }));
  for (let i = 0; i < 8; i++) assert.equal((await h.call('/api/avatar/token', { persona: 'gauri' })).body.ok, true);
  assert.equal((await h.call('/api/avatar/token', { persona: 'gauri' })).status, 429);
  const h2 = harness({ AVATAR_PROVIDER: 'simli', AVATAR_API_KEY: 'k', SIMLI_FACE_GAURI: 'g' }, async () => ({ ok: false, status: 400, json: async () => ({ detail: 'not ready' }) }));
  const r = await h2.call('/api/avatar/token', { persona: 'gauri' });
  assert.equal(r.status, 200); assert.equal(r.body.ok, false); assert.equal(r.body.reason, 'face-not-ready');
});

test('browser audio conversion: 24 kHz float to 16 kHz PCM16', () => {
  global.window = { document: {}, addEventListener() {} }; global.document = {};
  delete require.cache[require.resolve('../faces/avatar-stream.js')];
  require('../faces/avatar-stream.js');
  const pcm = window.DrishtiAvatar._toPcm16k(new Float32Array(2400).fill(0.5), 24000);
  assert.equal(pcm.length, 1600); assert.ok(Math.abs(pcm[10] - 16383) <= 1);
  delete global.window; delete global.document;
});
