'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
const { createKundliPhoto } = require('../src/channels/kundli-photo');

function req(method, headers, body) { const r = new EventEmitter(); r.method = method; r.headers = headers; r.socket = { remoteAddress: '1.2.3.' + Math.random() }; r.destroy = () => {}; setImmediate(() => { if (body) r.emit('data', body); r.emit('end'); }); return r; }
function res() { const r = { status: 0, headers: {}, body: '' }; r.writeHead = (s, h) => { r.status = s; r.headers = h || {}; }; r.end = b => { r.body = String(b || ''); }; return r; }
const URL_ = new URL('http://x/api/kundli-photo');

test('reads birth details from a Kundli photo and builds the chat starter', async () => {
  let sent;
  const handle = createKundliPhoto({ config: { geminiApiKey: 'k', geminiModel: 'm' }, fetchImpl: async (u, o) => { sent = JSON.parse(o.body); return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ found: true, name: 'Ishan', dateOfBirth: '2005-03-11', timeOfBirth: '10:30', placeOfBirth: 'Raipur, Chhattisgarh' }) }] } }] }) }; } });
  const r = res();
  await handle(req('POST', { origin: 'https://jeevaniti.com', 'content-type': 'image/jpeg' }, Buffer.from([1, 2, 3])), r, URL_);
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.headers['Access-Control-Allow-Origin'], 'https://jeevaniti.com');
  const out = JSON.parse(r.body);
  assert.strictEqual(out.message, 'Please make my Kundli. Name: Ishan. Date of birth: 2005-03-11. Time of birth: 10:30. Place of birth: Raipur, Chhattisgarh.');
  assert.strictEqual(sent.contents[0].parts[1].inline_data.mime_type, 'image/jpeg');
});

test('not a Kundli → found false; other sites get no CORS; non-images refused', async () => {
  const handle = createKundliPhoto({ config: { geminiApiKey: 'k', geminiModel: 'm' }, fetchImpl: async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"found":false,"name":"","dateOfBirth":"","timeOfBirth":"","placeOfBirth":""}' }] } }] }) }) });
  let r = res();
  await handle(req('POST', { origin: 'https://evil.example', 'content-type': 'image/png' }, Buffer.from([1])), r, URL_);
  assert.strictEqual(JSON.parse(r.body).found, false);
  assert.strictEqual(r.headers['Access-Control-Allow-Origin'], undefined);
  r = res();
  await handle(req('POST', { origin: 'https://jeevaniti.com', 'content-type': 'text/plain' }, Buffer.from('x')), r, URL_);
  assert.strictEqual(r.status, 415);
});
