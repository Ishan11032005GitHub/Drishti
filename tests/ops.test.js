'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
const { createOps } = require('../src/ops');

const NOW = Date.parse('2026-12-23T05:00:00Z');   // 10:30 IST
const ENV = { OPS_PASSWORD: 'team-pass', SHOPIFY_STORE_DOMAIN: 'shop.myshopify.com', SHOPIFY_ADMIN_TOKEN: 'x', AUTOMATION_SECRET: 'a', WHATSAPP_TOKEN: 't', WHATSAPP_PHONE_NUMBER_ID: '1', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_APP_SECRET: 's', OPS_REPORT_WHATSAPP: '9811111111' };
const ORDERS = [
  { name: '#1301', createdAt: '2026-12-22T06:00:00Z', cancelledAt: null, test: false, displayFinancialStatus: 'PAID', displayFulfillmentStatus: 'FULFILLED', totalPriceSet: { shopMoney: { amount: '1500.00', currencyCode: 'INR' } }, customer: { displayName: 'A' }, shippingAddress: { city: 'Pune' }, lineItems: { nodes: [{ title: 'Dhan Varsha Bracelet', quantity: 2 }] } },
  { name: '#1302', createdAt: '2026-12-22T09:00:00Z', cancelledAt: null, test: false, displayFinancialStatus: 'PENDING', displayFulfillmentStatus: 'UNFULFILLED', totalPriceSet: { shopMoney: { amount: '500.00', currencyCode: 'INR' } }, customer: { displayName: 'B' }, shippingAddress: null, lineItems: { nodes: [{ title: '5 Mukhi Rudraksh', quantity: 1 }] } },
  { name: '#1303', createdAt: '2026-12-22T10:00:00Z', cancelledAt: '2026-12-22T11:00:00Z', test: false, displayFinancialStatus: 'VOIDED', displayFulfillmentStatus: 'UNFULFILLED', totalPriceSet: { shopMoney: { amount: '999.00', currencyCode: 'INR' } }, customer: null, shippingAddress: null, lineItems: { nodes: [] } },
];

function setup() {
  const calls = { gemini: [], shopify: [], wa: [] };
  const fetchImpl = async (url, o) => {
    const body = JSON.parse(o.body);
    if (url.includes('myshopify.com')) {
      calls.shopify.push(body);
      if (body.query.includes('productVariants')) return { ok: true, json: async () => ({ data: { productVariants: { nodes: [{ displayName: 'Pyrite Tortoise', sku: 'PT1', inventoryQuantity: 2, inventoryItem: { tracked: true }, product: { status: 'ACTIVE' } }] } } }) };
      return { ok: true, json: async () => ({ data: { orders: { nodes: ORDERS, pageInfo: { hasNextPage: false, endCursor: null } } } }) };
    }
    if (url.includes('/ops/bookings')) return { ok: true, json: async () => ({ bookings: [{ slot: '2026-12-23T18:00', when: '23 Dec, 6:00 pm', expert: 'Acharya Mahesh Joshi', customer: 'K', phone: '••••••1234', status: 'Confirmed', fee: 501 }] }) };
    if (url.includes('graph.facebook.com')) { calls.wa.push(body); return { ok: true, json: async () => ({}) }; }
    calls.gemini.push(body);
    if (calls.gemini.length === 1) return { ok: true, json: async () => ({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'sales_summary', args: { from: '2026-12-22', to: '2026-12-22' } }, thoughtSignature: 'sig' }] } }] }) };
    const result = body.contents.at(-1).parts[0].functionResponse.response.result;
    return { ok: true, json: async () => ({ candidates: [{ content: { role: 'model', parts: [{ text: `Yesterday: ${result.orders} orders, ₹${result.sales}` }] } }] }) };
  };
  const ops = createOps({ config: { geminiApiKey: 'k', geminiModel: 'm', tokenSecret: 'ts' }, env: ENV, fetchImpl, now: () => NOW });
  return { ops, calls };
}
function req(method, path, { body, cookie } = {}) { const r = new EventEmitter(); r.method = method; r.headers = { host: 'x', 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }; r.socket = { remoteAddress: '1.1.1.1' }; r.setEncoding = () => {}; r.destroy = () => {}; setImmediate(() => { if (body) r.emit('data', JSON.stringify(body)); r.emit('end'); }); r.url = path; return r; }
function res() { const r = { status: 0, headers: {}, body: '' }; r.writeHead = (s, h) => { r.status = s; r.headers = h || {}; }; r.end = b => { r.body = String(b || ''); }; return r; }
async function hit(ops, method, path, opts) { const r = res(); await ops.handle(req(method, path, opts), r, new URL('http://x' + path)); return r; }

test('sign-in is required; wrong password refused; page served with strict CSP', async () => {
  const { ops } = setup();
  let r = await hit(ops, 'GET', '/ops');
  assert.strictEqual(r.status, 200); assert.match(r.headers['Content-Security-Policy'], /script-src 'self'/);
  r = await hit(ops, 'POST', '/ops/api/ask', { body: { history: [{ role: 'user', text: 'hi' }] } });
  assert.strictEqual(r.status, 401);
  r = await hit(ops, 'POST', '/ops/api/login', { body: { password: 'nope' } });
  assert.strictEqual(r.status, 401);
  r = await hit(ops, 'POST', '/ops/api/login', { body: { password: 'team-pass' } });
  assert.strictEqual(r.status, 200); assert.match(r.headers['Set-Cookie'], /HttpOnly; Secure; SameSite=Strict/);
});

test('questions are answered from Shopify data via tool calls (sales exclude voided orders)', async () => {
  const { ops, calls } = setup();
  const login = await hit(ops, 'POST', '/ops/api/login', { body: { password: 'team-pass' } });
  const cookie = login.headers['Set-Cookie'].split(';')[0];
  const r = await hit(ops, 'POST', '/ops/api/ask', { cookie, body: { history: [{ role: 'user', text: 'How did we do yesterday?' }] } });
  const out = JSON.parse(r.body);
  assert.strictEqual(out.answer, 'Yesterday: 2 orders, ₹2000');
  assert.deepStrictEqual(out.used, ['sales_summary']);
  assert.strictEqual(calls.gemini[1].contents[1].parts[0].thoughtSignature, 'sig', 'model turn echoed with its signature');
  assert.match(calls.shopify[0].variables.q, /created_at:>='2026-12-21T18:30:00.000Z' created_at:<'2026-12-22T18:30:00.000Z'/);
});

test('daily report: built from sales, stock and bookings, sent once after 9 am IST', async () => {
  const { ops, calls } = setup();
  const report = await ops.buildReport('2026-12-22');
  assert.deepStrictEqual(report, { day: '2026-12-22', orders: '2', sales: '₹2,000', average: '₹1,000', top: 'Dhan Varsha Bracelet (2)', lowStock: '1 item(s), e.g. Pyrite Tortoise (2)', bookingsToday: '1' });
  assert.strictEqual(await ops.reportIfDue(), 1);
  assert.strictEqual(await ops.reportIfDue(), null);
  assert.strictEqual(calls.wa.length, 1);
  assert.strictEqual(calls.wa[0].template.name, 'jv_daily_report');
  assert.strictEqual(calls.wa[0].to, '919811111111');
});
