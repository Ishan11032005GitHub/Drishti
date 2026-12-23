'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { createJourneys, CART_DELAY, FOLLOW_UP_DELAY } = require('../src/automation/journeys');
const { normalizePhone } = require('../src/automation/wa-api');

const ENV = { WHATSAPP_TOKEN: 't', WHATSAPP_PHONE_NUMBER_ID: '111', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_APP_SECRET: 's', SHOPIFY_WEBHOOK_SECRET: 'shop', AUTOMATION_SECRET: 'auto' };
function setup() {
  const sent = []; let clock = Date.parse('2026-12-23T10:00:00Z');
  const fetchImpl = async (url, o) => { sent.push(JSON.parse(o.body)); return { ok: true, json: async () => ({}) }; };
  const j = createJourneys({ env: ENV, fetchImpl, now: () => clock });
  return { j, sent, advance: ms => { clock += ms; }, at: () => clock };
}
function req(method, headers, body) { const r = new EventEmitter(); r.method = method; r.headers = headers; r.destroy = () => {}; setImmediate(() => { if (body) r.emit('data', Buffer.from(body)); r.emit('end'); }); return r; }
function res() { const r = { status: 0, body: '' }; r.writeHead = s => { r.status = s; }; r.end = b => { r.body = String(b || ''); }; return r; }
const wait = () => new Promise(r => setTimeout(r, 20));

test('phone numbers are normalised to WhatsApp format', () => {
  assert.strictEqual(normalizePhone('+91 96252 62039'), '919625262039');
  assert.strictEqual(normalizePhone('9625262039'), '919625262039');
  assert.strictEqual(normalizePhone('09625262039'), '919625262039');
  assert.strictEqual(normalizePhone('abc'), '');
});

test('order confirmed → shipped → delivered, each once', async () => {
  const { j, sent } = setup();
  const order = { id: 1, name: '#1246', total_price: '1299.00', currency: 'INR', phone: '+919625262039', customer: { first_name: 'Asha' }, fulfillments: [] };
  await j.onShopify('orders/create', order);
  await j.onShopify('orders/create', order);   // webhook retry
  await j.onShopify('orders/updated', { ...order, fulfillments: [{ status: 'success', tracking_url: 'https://track.example/1' }] });
  await j.onShopify('orders/updated', { ...order, fulfillments: [{ status: 'success', tracking_url: 'https://track.example/1', shipment_status: 'delivered' }] });
  assert.deepStrictEqual(sent.map(m => m.template.name), ['jv_order_confirmed', 'jv_order_shipped', 'jv_order_delivered']);
  assert.deepStrictEqual(sent[0].template.components[0].parameters.map(p => p.text), ['Asha', '#1246', '₹1,299']);
  assert.match(sent[1].template.components[0].parameters[2].text, /track\.example/);
  assert.strictEqual(sent[0].to, '919625262039');
});

test('abandoned cart: reminder after an hour, only with consent, cancelled by an order, respects STOP', async () => {
  const { j, sent, advance, at } = setup();
  const checkout = { token: 'tok1', updated_at: new Date(at()).toISOString(), phone: '9625262039', buyer_accepts_marketing: true, abandoned_checkout_url: 'https://jeevaniti.com/123/checkouts/tok1/recover?key=k', customer: { first_name: 'Ravi' } };
  assert.strictEqual(await j.onShopify('checkouts/update', { ...checkout, buyer_accepts_marketing: false }), 'skipped');
  assert.strictEqual(await j.onShopify('checkouts/update', checkout), 'scheduled');
  advance(CART_DELAY - 60000); await j.tick(); assert.strictEqual(sent.length, 0);
  advance(120000); await j.tick();
  assert.strictEqual(sent.length, 1);
  assert.strictEqual(sent[0].template.name, 'jv_cart_reminder');
  assert.strictEqual(sent[0].template.components[1].parameters[0].text, '123/checkouts/tok1/recover?key=k');
  // an order cancels a pending reminder
  await j.onShopify('checkouts/update', { ...checkout, token: 'tok2' });
  await j.onShopify('orders/create', { id: 9, name: '#9', checkout_token: 'tok2', total_price: '1', fulfillments: [] });
  advance(CART_DELAY * 2); await j.tick();
  assert.deepStrictEqual(sent.filter(m => m.template?.name === 'jv_cart_reminder').length, 1);
  // STOP blocks marketing
  await j.setOptOut('919625262039', true);
  await j.onShopify('checkouts/update', { ...checkout, token: 'tok3', updated_at: new Date(at()).toISOString() });
  advance(CART_DELAY * 2); await j.tick();
  assert.deepStrictEqual(sent.filter(m => m.template?.name === 'jv_cart_reminder').length, 1);
});

test('Drishti follow-up: once, only after a real chat without a recommendation', async () => {
  const { j, sent, advance } = setup();
  await j.onDrishtiTurn({ phone: '918888888888', conversationKey: 'k1', userTurns: 2, recommended: false, name: 'Meera' });
  await j.onDrishtiTurn({ phone: '918888888888', conversationKey: 'k1', userTurns: 3, recommended: false, name: 'Meera' });
  advance(FOLLOW_UP_DELAY + 1000); await j.tick();
  assert.strictEqual(sent.length, 1);
  assert.match(sent[0].text.body, /Namaste Meera/);
  await j.onDrishtiTurn({ phone: '918888888888', conversationKey: 'k1', userTurns: 5, recommended: false, name: 'Meera' });
  advance(FOLLOW_UP_DELAY + 1000); await j.tick();
  assert.strictEqual(sent.length, 1, 'never twice');
  await j.onDrishtiTurn({ phone: '917777777777', conversationKey: 'k2', userTurns: 4, recommended: true });
  advance(FOLLOW_UP_DELAY + 1000); await j.tick();
  assert.strictEqual(sent.length, 1);
});

test('webhooks: Shopify HMAC, signed bookings, tick needs the secret', async () => {
  const { j, sent, at } = setup();
  const body = JSON.stringify({ id: 5, name: '#5', total_price: '10', phone: '9625262039', fulfillments: [] });
  let r = res();
  await j.handle(req('POST', { 'x-shopify-hmac-sha256': 'bad', 'x-shopify-topic': 'orders/create' }, body), r, new URL('http://x/api/automation/shopify'));
  assert.strictEqual(r.status, 401);
  r = res();
  await j.handle(req('POST', { 'x-shopify-hmac-sha256': crypto.createHmac('sha256', 'shop').update(body).digest('base64'), 'x-shopify-topic': 'orders/create', 'x-shopify-webhook-id': 'w1' }, body), r, new URL('http://x/api/automation/shopify'));
  assert.strictEqual(r.status, 200); await wait();
  assert.strictEqual(sent[0].template.name, 'jv_order_confirmed');

  const booking = JSON.stringify({ event: 'confirmed', id: 'b1', phone: '+918888888888', customer: 'Kiran Rao', expert: 'Acharya Mahesh Joshi', when: '24 Dec, 6:00 pm', ts: at() });
  r = res();
  await j.handle(req('POST', { 'x-jeevaniti-signature': 'sha256=' + crypto.createHmac('sha256', 'auto').update(booking).digest('hex') }, booking), r, new URL('http://x/api/automation/booking'));
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(sent[1].template.components[0].parameters.map(p => p.text), ['Kiran', 'Acharya Mahesh Joshi', '24 Dec, 6:00 pm']);
  r = res();
  await j.handle(req('POST', { 'x-jeevaniti-signature': 'sha256=nope' }, booking), r, new URL('http://x/api/automation/booking'));
  assert.strictEqual(r.status, 401);
  r = res();
  await j.handle(req('POST', {}, ''), r, new URL('http://x/api/automation/tick'));
  assert.strictEqual(r.status, 401);
  r = res();
  await j.handle(req('POST', { authorization: 'Bearer auto' }, ''), r, new URL('http://x/api/automation/tick'));
  assert.strictEqual(r.status, 200);
});
