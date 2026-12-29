'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const path = require('path');
const { EventEmitter } = require('events');
const { calculateChart, calculateTransit, calculateTransitTimeline } = require('../src/astrology/chart-engine');
const { createConversationEngine } = require('../src/channels/conversation');
const { createWhatsApp, toWhatsApp, chunks } = require('../src/channels/whatsapp');

const ROOT = path.join(__dirname, '..');
const ENV = { WHATSAPP_TOKEN: 't', WHATSAPP_PHONE_NUMBER_ID: '111', WHATSAPP_VERIFY_TOKEN: 'verify-me', WHATSAPP_APP_SECRET: 'app-secret' };

function engineWith(consult) {
  const calls = [];
  const engine = createConversationEngine({
    config: { geminiApiKey: 'x' }, rootDir: ROOT,
    searchLocations: async q => (/raipur/i.test(q) ? [{ label: 'Raipur, Chhattisgarh, India', latitude: 21.2514, longitude: 81.6296, timeZone: 'Asia/Kolkata', countryCode: 'IN' }] : []),
    calculateChart, calculateTransit, calculateTransitTimeline,
    createSemanticConsultation: async (cfg, input) => { calls.push(input); return consult(input); },
  });
  return { engine, calls };
}

test('birth details → Kundli, then the held question is answered with the chart, like the web chat', async () => {
  const { engine, calls } = engineWith(input => ({ answer: `Answer for ${input.message} (lagna ${input.chart?.lagna || input.chart?.ascendant?.sign || 'none'})`, lifeDomain: 'career' }));
  const c = engine.newConversation();
  const first = await engine.respond(c, 'Will I get a new job this year?');
  assert.strictEqual(c.heldQuestion, 'Will I get a new job this year?');
  assert.ok(first.length === 1);
  const second = await engine.respond(c, 'Ishan, 11 March 2005, 10:30 am, Raipur');
  assert.ok(second.some(t => /^Got it — 2005-03-11, 10:30, Raipur/.test(t)), second.join('\n'));
  assert.ok(second.some(t => /Your Kundli is ready, Ishan/.test(t)));
  const last = second[second.length - 1];
  assert.match(last, /^Answer for Will I get a new job this year\?/);
  assert.ok(c.state.chart && c.state.lagna);
  const payload = calls[calls.length - 1];
  assert.strictEqual(payload.conversation.channel, 'chat');
  assert.strictEqual(payload.profile.birthplace, 'Raipur, Chhattisgarh, India');
  assert.equal(payload.jeevaniti, undefined);
  assert.ok(payload.chart, 'chart context is sent');
  assert.strictEqual(c.heldQuestion, '');
});

test('missing birth details are asked for, one by one', async () => {
  const { engine } = engineWith(() => ({ answer: 'ok' }));
  const c = engine.newConversation();
  const out = await engine.respond(c, 'Make my kundli. DOB 11 March 2005');
  assert.ok(c.awaitingBirth);
  assert.match(out.join('\n'), /time|place/i);
});

test('referral requests continue the WhatsApp conversation', async () => {
  const { engine, calls } = engineWith(() => ({ answer: 'What would you like to explore together?' }));
  const out = await engine.respond(engine.newConversation(), 'Recommend me a human astrologer');
  assert.deepStrictEqual(out, ['What would you like to explore together?']);
  assert.strictEqual(calls[0].conversation.channel, 'chat');
});

test('Markdown is converted to WhatsApp formatting and long replies are split', () => {
  assert.strictEqual(toWhatsApp('**Career**\n- one\n- two\n[Book now](https://jeevaniti.com/pages/astrologers)'), '*Career*\n• one\n• two\nBook now: https://jeevaniti.com/pages/astrologers');
  const parts = chunks('word '.repeat(2000));
  assert.ok(parts.length > 1 && parts.every(p => p.length <= 3900));
});

function fakeReq(method, body, headers = {}) {
  const req = new EventEmitter(); req.method = method; req.headers = headers; req.destroy = () => {};
  setImmediate(() => { if (body) req.emit('data', Buffer.from(body)); req.emit('end'); });
  return req;
}
function fakeRes() { const r = { status: 0, body: '' }; r.writeHead = s => { r.status = s; }; r.end = b => { r.body = String(b || ''); }; return r; }
const sign = raw => 'sha256=' + crypto.createHmac('sha256', ENV.WHATSAPP_APP_SECRET).update(raw).digest('hex');

test('webhook: verification, signature check, reply through the Graph API', async () => {
  const sent = [];
  const fetchImpl = async (url, opts) => { sent.push({ url, body: JSON.parse(opts.body), auth: opts.headers.Authorization }); return { ok: true, json: async () => ({}) }; };
  const engine = { newConversation: () => ({ state: {}, session: { turns: [] } }), respond: async (c, text) => [`**You said** ${text}`] };
  const handle = createWhatsApp({ engine, db: null, env: ENV, fetchImpl });

  let res = fakeRes();
  await handle(fakeReq('GET'), res, new URL('http://x/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=12345'));
  assert.strictEqual(res.status, 200); assert.strictEqual(res.body, '12345');
  res = fakeRes();
  await handle(fakeReq('GET'), res, new URL('http://x/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=1'));
  assert.strictEqual(res.status, 403);

  const raw = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: '111' }, messages: [{ id: 'wamid.1', from: '919999999999', type: 'text', text: { body: 'hello' } }] } }] }] });
  res = fakeRes();
  await handle(fakeReq('POST', raw, { 'x-hub-signature-256': 'sha256=bad' }), res, new URL('http://x/api/whatsapp/webhook'));
  assert.strictEqual(res.status, 401);

  res = fakeRes();
  await handle(fakeReq('POST', raw, { 'x-hub-signature-256': sign(raw) }), res, new URL('http://x/api/whatsapp/webhook'));
  assert.strictEqual(res.status, 200);
  // same message id again (Meta retry) is ignored
  await handle(fakeReq('POST', raw, { 'x-hub-signature-256': sign(raw) }), fakeRes(), new URL('http://x/api/whatsapp/webhook'));
  await new Promise(r => setTimeout(r, 50));
  const texts = sent.filter(s => s.body.type === 'text');
  assert.strictEqual(texts.length, 1);
  assert.strictEqual(texts[0].body.to, '919999999999');
  assert.strictEqual(texts[0].body.text.body, '*You said* hello');
  assert.match(texts[0].url, /graph\.facebook\.com\/v26\.0\/111\/messages$/);
  assert.strictEqual(texts[0].auth, 'Bearer t');
  assert.ok(sent.some(s => s.body.status === 'read' && s.body.typing_indicator));
});

test('webhook is off until all WhatsApp settings are present', async () => {
  const handle = createWhatsApp({ engine: {}, db: null, env: {}, fetchImpl: async () => ({}) });
  const res = fakeRes();
  await handle(fakeReq('GET'), res, new URL('http://x/api/whatsapp/webhook'));
  assert.strictEqual(res.status, 404);
});

test('when Gemini is unavailable, WhatsApp gives the website chat’s own local reply', async () => {
  const down = async () => { throw Object.assign(new Error('billing'), { code: 'GEMINI_BILLING_REQUIRED' }); };
  const engine = createConversationEngine({ config: { geminiApiKey: 'x' }, rootDir: ROOT, searchLocations: async () => [], calculateChart, calculateTransit, calculateTransitTimeline, createSemanticConsultation: down });
  const c = engine.newConversation();
  c.state = { language: 'english', name: 'A', dob: '2005-03-11', time: '10:30', place: 'Raipur', latitude: 21.25, longitude: 81.63, utcOffset: 5.5 };
  c.state.chart = await calculateChart(c.state, { rootDir: ROOT });
  const out = await engine.respond(c, 'How will my career go?');
  assert.strictEqual(out.length, 1);
  assert.ok(out[0].length > 40 && !/send your question again/i.test(out[0]), out[0]);
  assert.match(out[0], /Mahadasha|Lagna/);
  const noChart = await engine.respond(engine.newConversation(), 'When will I die?');
  assert.match(noChart.join(' '), /can’t predict death or longevity/);
});

test('voice notes are downloaded, transcribed and answered like typed messages; images ask for text', async () => {
  const sent = [], heard = [];
  const fetchImpl = async (url, opts = {}) => {
    if (/\/v26\.0\/media-1$/.test(url)) return { ok: true, json: async () => ({ url: 'https://lookaside.fbsbx.com/media-1', mime_type: 'audio/ogg; codecs=opus', file_size: 4 }) };
    if (url === 'https://lookaside.fbsbx.com/media-1') { assert.strictEqual(opts.headers.Authorization, 'Bearer t'); return { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer }; }
    sent.push(JSON.parse(opts.body)); return { ok: true, json: async () => ({}) };
  };
  const engine = { newConversation: () => ({ state: {}, session: { turns: [] } }), respond: async (c, text) => { heard.push(text); return [`answer to ${text}`]; } };
  const transcribe = async (audio, mime) => { assert.strictEqual(audio.length, 4); assert.match(mime, /^audio\/ogg/); return 'meri shaadi kab hogi?'; };
  const handle = createWhatsApp({ engine, db: null, env: ENV, fetchImpl, transcribe });
  const post = async messages => { const raw = JSON.stringify({ entry: [{ changes: [{ value: { messages } }] }] }); await handle(fakeReq('POST', raw, { 'x-hub-signature-256': sign(raw) }), fakeRes(), new URL('http://x/api/whatsapp/webhook')); };
  await post([{ id: 'v1', from: '918888888888', type: 'audio', audio: { id: 'media-1', voice: true } }]);
  await post([{ id: 'i1', from: '917777777777', type: 'image', image: { id: 'img' } }]);
  await post([{ id: 'i2', from: '916666666666', type: 'image', image: { id: 'img', caption: 'Is this a good gemstone for me?' } }]);
  await new Promise(r => setTimeout(r, 80));
  const texts = sent.filter(s => s.type === 'text');
  assert.deepStrictEqual(heard, ['meri shaadi kab hogi?', 'Is this a good gemstone for me?']);
  assert.ok(texts.some(t => t.to === '918888888888' && t.text.body === 'answer to meri shaadi kab hogi?'));
  assert.ok(texts.some(t => t.to === '917777777777' && /voice note/.test(t.text.body)));
});

test('transcription calls Gemini with the audio inline', async () => {
  const { transcribe } = require('../src/channels/transcribe');
  let body;
  const text = await transcribe({ geminiApiKey: 'k', geminiModel: 'm1' }, Buffer.from('abc'), 'audio/ogg; codecs=opus', async (url, opts) => { body = JSON.parse(opts.body); assert.match(url, /models\/m1:generateContent$/); return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'DOB 11 March 2005' }] } }] }) }; });
  assert.strictEqual(text, 'DOB 11 March 2005');
  assert.strictEqual(body.contents[0].parts[1].inline_data.mime_type, 'audio/ogg');
  assert.strictEqual(body.contents[0].parts[1].inline_data.data, Buffer.from('abc').toString('base64'));
});
