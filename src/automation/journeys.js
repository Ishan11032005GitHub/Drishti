'use strict';
/* Automated WhatsApp journeys:
   - Shopify orders: confirmed (orders/create), shipped + delivered (orders/updated)
   - Abandoned cart: checkouts/create|update → reminder after CART_DELAY if not completed (marketing consent only)
   - Bookings (Jeevaniti app backend → signed POST): confirmed, ~1 hour reminder, cancelled
   - Drishti follow-up: after a WhatsApp chat, one nudge to book a human astrologer inside the 24h reply window
   Delayed messages are jobs in Postgres (in memory without a database), run by /api/automation/tick and a timer. */
const crypto = require('crypto');
const { createWaApi, normalizePhone } = require('./wa-api');

const T = { orderConfirmed: 'jv_order_confirmed', orderShipped: 'jv_order_shipped', orderDelivered: 'jv_order_delivered', cartReminder: 'jv_cart_reminder', bookingConfirmed: 'jv_booking_confirmed', bookingReminder: 'jv_booking_reminder', bookingCancelled: 'jv_booking_cancelled' };
const CART_DELAY = 60 * 60 * 1000, FOLLOW_UP_DELAY = 20 * 60 * 60 * 1000, MAX_BODY = 2 * 1024 * 1024;
const ASTRO_URL = 'https://jeevaniti.com/pages/astrologers';

const firstName = (...names) => { for (const n of names) { const v = String(n || '').trim().split(/\s+/)[0]; if (v) return v.slice(0, 40); } return 'there'; };
const money = (amount, currency) => { const n = Number(amount); return Number.isFinite(n) ? `${currency === 'INR' || !currency ? '₹' : currency + ' '}${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : String(amount || ''); };
const hashPhone = (phone, salt) => crypto.createHash('sha256').update(`${salt}|optout|${phone}`).digest('hex');
const safeEqual = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && crypto.timingSafeEqual(x, y); };

function readBody(req) {
  return new Promise((resolve, reject) => { const parts = []; let size = 0;
    req.on('data', d => { size += d.length; if (size > MAX_BODY) { reject(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); } else parts.push(d); });
    req.on('end', () => resolve(Buffer.concat(parts))); req.on('error', reject); });
}

function createJourneys({ db = null, env = process.env, fetchImpl = globalThis.fetch, now = () => Date.now(), wa = null, extraTick = null } = {}) {
  wa = wa || createWaApi({ env, fetchImpl });
  const mem = { jobs: new Map(), sent: new Set(), optout: new Set() };
  const salt = () => String(env.WHATSAPP_APP_SECRET || env.AUTOMATION_SECRET || 'jeevaniti');

  // ---- storage ----
  async function once(key) {   // true the first time a key is seen (dedupes webhook retries and repeated updates)
    if (db) { const r = await db.query('INSERT INTO automation_sent(key) VALUES($1) ON CONFLICT DO NOTHING', [key]); return r.rowCount > 0; }
    if (mem.sent.has(key)) return false; mem.sent.add(key); return true;
  }
  async function forgetOnce(key) { if (db) await db.query('DELETE FROM automation_sent WHERE key=$1', [key]); else mem.sent.delete(key); }
  async function schedule(id, kind, dueAt, payload) {
    if (db) await db.query(`INSERT INTO automation_jobs(id,kind,due_at,payload,status,attempts) VALUES($1,$2,$3,$4,'pending',0)
      ON CONFLICT (id) DO UPDATE SET kind=EXCLUDED.kind, due_at=EXCLUDED.due_at, payload=EXCLUDED.payload, status='pending', attempts=0, updated_at=now()`, [id, kind, new Date(dueAt), payload]);
    else mem.jobs.set(id, { id, kind, due_at: dueAt, payload, status: 'pending', attempts: 0 });
  }
  async function cancel(id) { if (db) await db.query(`UPDATE automation_jobs SET status='cancelled', updated_at=now() WHERE id=$1 AND status='pending'`, [id]); else { const j = mem.jobs.get(id); if (j && j.status === 'pending') j.status = 'cancelled'; } }
  async function due(limit = 25) {
    if (db) { const r = await db.query(`UPDATE automation_jobs SET status='running', attempts=attempts+1, updated_at=now() WHERE id IN (SELECT id FROM automation_jobs WHERE status='pending' AND due_at<=now() ORDER BY due_at LIMIT $1 FOR UPDATE SKIP LOCKED) RETURNING *`, [limit]); return r.rows; }
    return [...mem.jobs.values()].filter(j => j.status === 'pending' && j.due_at <= now()).slice(0, limit).map(j => { j.status = 'running'; j.attempts += 1; return j; });
  }
  async function finish(job, status) {
    if (db) await db.query(`UPDATE automation_jobs SET status=$2, payload=CASE WHEN $2 IN ('sent','skipped','failed') THEN '{}'::jsonb ELSE payload END, updated_at=now() WHERE id=$1`, [job.id, status]);
    else { const j = mem.jobs.get(job.id); if (j) { j.status = status; if (status !== 'pending') j.payload = {}; } }
  }
  async function retryLater(job) {
    if (job.attempts >= 4) return finish(job, 'failed');
    if (db) await db.query(`UPDATE automation_jobs SET status='pending', due_at=now() + interval '15 minutes', updated_at=now() WHERE id=$1`, [job.id]);
    else { const j = mem.jobs.get(job.id); if (j) { j.status = 'pending'; j.due_at = now() + 15 * 60000; } }
  }
  async function optedOut(phone) {
    const h = hashPhone(phone, salt());
    if (db) { const r = await db.query('SELECT 1 FROM automation_optout WHERE phone_hash=$1', [h]); return r.rowCount > 0; }
    return mem.optout.has(h);
  }
  async function setOptOut(phone, out) {
    const h = hashPhone(phone, salt());
    if (db) await (out ? db.query('INSERT INTO automation_optout(phone_hash) VALUES($1) ON CONFLICT DO NOTHING', [h]) : db.query('DELETE FROM automation_optout WHERE phone_hash=$1', [h]));
    else if (out) mem.optout.add(h); else mem.optout.delete(h);
  }

  // Send once per key. Marketing messages also respect STOP.
  async function deliver(key, phone, fn, { marketing = false } = {}) {
    if (!phone || !wa.configured()) return 'skipped';
    if (marketing && await optedOut(phone)) return 'skipped';
    if (!(await once(key))) return 'duplicate';
    try { await fn(); return 'sent'; }
    catch (error) { await forgetOnce(key); console.warn('[journeys]', key.split(':')[0], error.message); throw error; }
  }

  // ---- Shopify ----
  const orderPhone = o => normalizePhone(o.phone || o.customer?.phone || o.shipping_address?.phone || o.billing_address?.phone);
  const orderName = o => firstName(o.shipping_address?.first_name, o.customer?.first_name, o.billing_address?.first_name);
  async function onShopify(topic, o) {
    if (topic === 'orders/create') {
      if (o.checkout_token) await cancel(`cart:${o.checkout_token}`);
      if (o.cancelled_at || o.test) return 'skipped';
      const phone = orderPhone(o);
      return deliver(`order-confirmed:${o.id}`, phone, () => wa.template(phone, T.orderConfirmed, [orderName(o), o.name, money(o.total_price, o.currency)]));
    }
    if (topic === 'orders/updated' || topic === 'orders/fulfilled') {
      if (o.cancelled_at || o.test) return 'skipped';
      const phone = orderPhone(o), fulfillments = (o.fulfillments || []).filter(f => f.status !== 'cancelled');
      const results = [];
      const shipped = fulfillments.find(f => f.status === 'success');
      if (shipped) {
        const tracking = shipped.tracking_url || (shipped.tracking_urls || [])[0] || '';
        results.push(await deliver(`order-shipped:${o.id}`, phone, () => wa.template(phone, T.orderShipped, [orderName(o), o.name, tracking ? `Track it here: ${tracking}` : 'We will share tracking details soon.'])));
      }
      if (fulfillments.some(f => f.shipment_status === 'delivered'))
        results.push(await deliver(`order-delivered:${o.id}`, phone, () => wa.template(phone, T.orderDelivered, [orderName(o), o.name])));
      return results.join(',') || 'skipped';
    }
    if (topic === 'checkouts/create' || topic === 'checkouts/update') {
      const key = `cart:${o.token}`;
      if (!o.token) return 'skipped';
      if (o.completed_at) { await cancel(key); return 'cancelled'; }
      const consent = o.buyer_accepts_marketing === true || o.buyer_accepts_sms_marketing === true || o.customer?.sms_marketing_consent?.state === 'subscribed' || o.customer?.accepts_marketing === true;
      const phone = normalizePhone(o.phone || o.sms_marketing_phone || o.customer?.phone || o.shipping_address?.phone || o.billing_address?.phone);
      if (!consent || !phone || !o.abandoned_checkout_url) return 'skipped';
      const at = Date.parse(o.updated_at || o.created_at) || now();
      await schedule(key, 'cart', at + CART_DELAY, { phone, name: firstName(o.shipping_address?.first_name, o.customer?.first_name, o.billing_address?.first_name), url: o.abandoned_checkout_url });
      return 'scheduled';
    }
    return 'ignored';
  }

  // ---- bookings (Jeevaniti app backend) ----
  async function onBooking(b) {
    const phone = normalizePhone(b.phone), args = [firstName(b.customer), String(b.expert || 'your astrologer').slice(0, 80), String(b.when || '').slice(0, 60)];
    if (b.event === 'confirmed') return deliver(`booking-confirmed:${b.id}`, phone, () => wa.template(phone, T.bookingConfirmed, args));
    if (b.event === 'reminder') return deliver(`booking-reminder:${b.id}`, phone, () => wa.template(phone, T.bookingReminder, args));
    if (b.event === 'cancelled') return deliver(`booking-cancelled:${b.id}`, phone, () => wa.template(phone, T.bookingCancelled, args));
    return 'ignored';
  }

  // ---- Drishti WhatsApp follow-up (called by the WhatsApp channel after each reply) ----
  async function onDrishtiTurn({ phone, conversationKey, userTurns, recommended, name }) {
    const id = `followup:${conversationKey}`;
    if (recommended || userTurns < 3) { if (recommended) await cancel(id); return; }
    if (db) { const r = await db.query('SELECT 1 FROM automation_sent WHERE key=$1', [id]); if (r.rowCount) return; } else if (mem.sent.has(id)) return;
    await schedule(id, 'followup', now() + FOLLOW_UP_DELAY, { phone, name: firstName(name), lastAt: now() });
  }

  async function runJob(job) {
    const p = job.payload || {};
    if (job.kind === 'cart') return deliver(job.id, p.phone, () => wa.template(p.phone, T.cartReminder, [p.name], String(p.url).replace(/^https:\/\/[^/]+\//, '')), { marketing: true });
    if (job.kind === 'followup') {
      if (now() - Number(p.lastAt || 0) > 23.5 * 60 * 60 * 1000) return 'skipped';   // outside WhatsApp's free-reply window
      return deliver(job.id, p.phone, () => wa.text(p.phone, `Namaste ${p.name} 🙏\n\nThank you for talking with Drishti yesterday. If you'd like a deeper, personal reading, our verified Jeevan Niti astrologers can look at your full chart and answer your questions live.\n\nBook a session: ${ASTRO_URL}\n\nReply STOP to stop these reminders.`), { marketing: true });
    }
    return 'skipped';
  }

  let ticking = false;
  async function tick() {
    if (ticking) return { busy: true };
    ticking = true;
    const out = { ran: 0, sent: 0, failed: 0 };
    try {
      for (const job of await due()) {
        out.ran += 1;
        try { const r = await runJob(job); await finish(job, r === 'sent' ? 'sent' : 'skipped'); if (r === 'sent') out.sent += 1; }
        catch (error) { out.failed += 1; if (error.status >= 400 && error.status < 500 && error.status !== 429) await finish(job, 'failed'); else await retryLater(job); }
      }
      if (extraTick) { try { out.extra = await extraTick(); } catch (error) { out.extraError = error.message; } }
      if (db) await db.query(`DELETE FROM automation_jobs WHERE status IN ('sent','skipped','failed','cancelled') AND updated_at < now() - interval '30 days'`).catch(() => {});
    } finally { ticking = false; }
    return out;
  }

  // ---- HTTP ----
  return {
    tick, onShopify, onBooking, onDrishtiTurn, setOptOut, optedOut,
    async handle(req, res, url) {
      if (!url.pathname.startsWith('/api/automation/')) return false;
      const send = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); return true; };
      if (req.method !== 'POST') return send(405, { ok: false });
      let raw; try { raw = await readBody(req); } catch (e) { return send(e.status || 400, { ok: false }); }
      if (url.pathname === '/api/automation/tick') {
        if (!env.AUTOMATION_SECRET || !safeEqual(req.headers.authorization, `Bearer ${env.AUTOMATION_SECRET}`)) return send(401, { ok: false });
        return send(200, { ok: true, ...(await tick()) });
      }
      if (url.pathname === '/api/automation/shopify') {
        const secret = env.SHOPIFY_WEBHOOK_SECRET;
        const expected = secret ? crypto.createHmac('sha256', secret).update(raw).digest('base64') : '';
        if (!secret || !safeEqual(req.headers['x-shopify-hmac-sha256'], expected)) return send(401, { ok: false });
        const topic = String(req.headers['x-shopify-topic'] || ''), id = String(req.headers['x-shopify-webhook-id'] || '');
        if (id && !(await once(`shopify-webhook:${id}`))) return send(200, { ok: true, duplicate: true });
        let body; try { body = JSON.parse(raw.toString('utf8')); } catch { return send(400, { ok: false }); }
        send(200, { ok: true });   // Shopify wants a fast 200; work continues
        onShopify(topic, body).catch(e => console.warn('[journeys] shopify', topic, e.message));
        return true;
      }
      if (url.pathname === '/api/automation/booking') {
        const secret = env.AUTOMATION_SECRET;
        const expected = secret ? 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex') : '';
        if (!secret || !safeEqual(req.headers['x-jeevaniti-signature'], expected)) return send(401, { ok: false });
        let body; try { body = JSON.parse(raw.toString('utf8')); } catch { return send(400, { ok: false }); }
        if (Math.abs(now() - Number(body.ts || 0)) > 10 * 60 * 1000) return send(401, { ok: false, error: 'stale' });
        try { return send(200, { ok: true, result: await onBooking(body) }); } catch (e) { return send(502, { ok: false, error: e.message }); }
      }
      return send(404, { ok: false });
    },
  };
}

module.exports = { createJourneys, TEMPLATES: T, CART_DELAY, FOLLOW_UP_DELAY };
