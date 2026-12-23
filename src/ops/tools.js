'use strict';
/* Data tools for the Jeevaniti ops assistant: Shopify Admin (orders, sales, stock) and app bookings. Read-only. */
const crypto = require('crypto');

const IST = 5.5 * 3600 * 1000;
const istDate = ms => new Date(ms + IST).toISOString().slice(0, 10);
// "2026-12-23" (IST day) → UTC ISO at IST midnight
const istStart = day => new Date(Date.parse(`${day}T00:00:00+05:30`)).toISOString();
const SALE_EXCLUDED = new Set(['VOIDED', 'REFUNDED']);

function createTools({ env = process.env, fetchImpl = globalThis.fetch, now = () => Date.now() } = {}) {
  const shopReady = () => Boolean(env.SHOPIFY_STORE_DOMAIN && env.SHOPIFY_ADMIN_TOKEN);
  async function gql(query, variables = {}) {
    if (!shopReady()) throw Object.assign(new Error('Shopify data is not connected yet (SHOPIFY_STORE_DOMAIN / SHOPIFY_ADMIN_TOKEN missing).'), { code: 'NOT_CONFIGURED' });
    const domain = String(env.SHOPIFY_STORE_DOMAIN).replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    const res = await fetchImpl(`https://${domain}/admin/api/${env.SHOPIFY_API_VERSION || '2026-10'}/graphql.json`, { method: 'POST', headers: { 'X-Shopify-Access-Token': env.SHOPIFY_ADMIN_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(20000) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.errors) throw new Error(`Shopify ${res.status}: ${JSON.stringify(body.errors || body).slice(0, 200)}`);
    return body.data;
  }

  const ORDER_FIELDS = 'name createdAt cancelledAt test displayFinancialStatus displayFulfillmentStatus totalPriceSet { shopMoney { amount currencyCode } } customer { displayName } shippingAddress { city province } lineItems(first: 20) { nodes { title quantity } }';
  async function fetchOrders(search, max = 500) {
    const out = []; let after = null;
    while (out.length < max) {
      const data = await gql(`query($q:String,$after:String){ orders(first:100, after:$after, query:$q, sortKey:CREATED_AT, reverse:true){ nodes{ ${ORDER_FIELDS} } pageInfo{ hasNextPage endCursor } } }`, { q: search, after });
      out.push(...data.orders.nodes);
      if (!data.orders.pageInfo.hasNextPage) break;
      after = data.orders.pageInfo.endCursor;
    }
    return out.slice(0, max);
  }
  const shapeOrder = o => ({ order: o.name, placed: new Date(Date.parse(o.createdAt) + IST).toISOString().slice(0, 16).replace('T', ' ') + ' IST', total: Number(o.totalPriceSet?.shopMoney?.amount || 0), payment: o.displayFinancialStatus, fulfilment: o.displayFulfillmentStatus, cancelled: Boolean(o.cancelledAt), customer: o.customer?.displayName || '', city: [o.shippingAddress?.city, o.shippingAddress?.province].filter(Boolean).join(', '), items: o.lineItems.nodes.map(i => `${i.quantity}× ${i.title}`) });
  const range = (from, to) => { const f = from || istDate(now()), t = to || f; return { from: f, to: t, search: `created_at:>='${istStart(f)}' created_at:<'${istStart(istDate(Date.parse(istStart(t)) + 86400000 + 3600000))}'` }; };

  async function bookingsFeed() {
    const secret = env.AUTOMATION_SECRET;
    if (!secret) throw Object.assign(new Error('App bookings are not connected yet (AUTOMATION_SECRET missing).'), { code: 'NOT_CONFIGURED' });
    const body = JSON.stringify({ ts: now() });
    const res = await fetchImpl(env.APP_BACKEND_URL ? `${env.APP_BACKEND_URL.replace(/\/$/, '')}/ops/bookings` : 'https://jeevaniti-backend-test-7cvf.onrender.com/ops/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Jeevaniti-Signature': 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex') }, body, signal: AbortSignal.timeout(60000) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`App backend ${res.status}: ${out.error || ''}`);
    return out.bookings || [];
  }

  const impl = {
    async orders({ from, to, status, search, limit = 20 } = {}) {
      const r = range(from, to);
      let q = r.search;
      if (search) q = String(search).slice(0, 80);
      const list = (await fetchOrders(q, Math.min(Number(limit) || 20, 100) * (status ? 5 : 1))).map(shapeOrder)
        .filter(o => !status || [o.payment, o.fulfilment].some(s => String(s).toLowerCase().includes(String(status).toLowerCase())));
      return { period: search ? null : `${r.from} to ${r.to}`, count: list.length, orders: list.slice(0, Math.min(Number(limit) || 20, 100)) };
    },
    async sales_summary({ from, to } = {}) {
      const r = range(from, to);
      const all = (await fetchOrders(r.search, 2000)).filter(o => !o.test);
      const counted = all.filter(o => !o.cancelledAt && !SALE_EXCLUDED.has(o.displayFinancialStatus));
      const products = new Map();
      for (const o of counted) for (const i of o.lineItems.nodes) products.set(i.title, (products.get(i.title) || 0) + i.quantity);
      const total = counted.reduce((s, o) => s + Number(o.totalPriceSet?.shopMoney?.amount || 0), 0);
      const byPayment = {}; for (const o of counted) byPayment[o.displayFinancialStatus] = (byPayment[o.displayFinancialStatus] || 0) + 1;
      return { period: `${r.from} to ${r.to} (IST)`, orders: counted.length, cancelledOrVoided: all.length - counted.length, sales: Math.round(total * 100) / 100, currency: all[0]?.totalPriceSet?.shopMoney?.currencyCode || 'INR', averageOrder: counted.length ? Math.round(total / counted.length) : 0, byPaymentStatus: byPayment,
        topProducts: [...products.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([title, quantity]) => ({ title, quantity })), note: 'Pending payment (often cash on delivery) is included; voided, refunded, cancelled and test orders are not.' };
    },
    async low_stock({ threshold = 5 } = {}) {
      const n = Math.max(0, Math.min(Number(threshold) || 5, 1000));
      const data = await gql(`query($q:String){ productVariants(first:100, query:$q){ nodes{ displayName sku inventoryQuantity inventoryItem{ tracked } product{ status } } } }`, { q: `inventory_quantity:<=${n}` });
      const items = data.productVariants.nodes.filter(v => v.product?.status === 'ACTIVE' && v.inventoryItem?.tracked !== false).map(v => ({ item: v.displayName, sku: v.sku || '', inStock: v.inventoryQuantity })).sort((a, b) => a.inStock - b.inStock);
      return { threshold: n, count: items.length, items };
    },
    async bookings({ days = 7, includePast = false } = {}) {
      const list = await bookingsFeed(), t = now(), end = t + Math.min(Number(days) || 7, 30) * 86400000;
      const rows = list.filter(b => { const at = Date.parse(`${b.slot}:00+05:30`); return (includePast ? at >= t - 7 * 86400000 : at >= t - 3600000) && at <= end; });
      const byStatus = {}; for (const b of rows) byStatus[b.status] = (byStatus[b.status] || 0) + 1;
      return { from: 'now', days: Math.min(Number(days) || 7, 30), count: rows.length, byStatus, bookings: rows.map(b => ({ when: b.when, astrologer: b.expert, customer: b.customer || '', phone: b.phone, status: b.status, fee: b.fee, topic: b.topic || '' })), note: 'Bookings made in the Jeevaniti app. Website bookings are handled by the services site and are not included.' };
    },
  };

  const declarations = [
    { name: 'orders', description: 'List Shopify orders for an IST date range (default today), optionally filtered by payment/fulfilment status words, or find orders by a search such as an order number "#1245", customer name or email.', parameters: { type: 'object', properties: { from: { type: 'string', description: 'YYYY-MM-DD (IST)' }, to: { type: 'string', description: 'YYYY-MM-DD (IST), inclusive' }, status: { type: 'string', description: 'e.g. pending, paid, unfulfilled, fulfilled' }, search: { type: 'string', description: 'order number, customer name or email' }, limit: { type: 'integer' } } } },
    { name: 'sales_summary', description: 'Sales totals for an IST date range (default today): order count, sales amount, average order, payment status split, top products.', parameters: { type: 'object', properties: { from: { type: 'string', description: 'YYYY-MM-DD (IST)' }, to: { type: 'string', description: 'YYYY-MM-DD (IST), inclusive' } } } },
    { name: 'low_stock', description: 'Active products whose stock is at or below a threshold (default 5).', parameters: { type: 'object', properties: { threshold: { type: 'integer' } } } },
    { name: 'bookings', description: 'Astrologer consultations booked in the Jeevaniti app: upcoming in the next N days (default 7, max 30), optionally including the last 7 days.', parameters: { type: 'object', properties: { days: { type: 'integer' }, includePast: { type: 'boolean' } } } },
  ];

  return { impl, declarations, shopReady, istDate };
}

module.exports = { createTools, istDate };
