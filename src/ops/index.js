'use strict';
/* /ops — the Jeevaniti team's internal assistant (orders, stock, bookings, support drafts, sales reports)
   and the 9 am daily report on WhatsApp. Off until OPS_PASSWORD is set. */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { createTools } = require('./tools');
const { createAgent } = require('./agent');
const { createWaApi, normalizePhone } = require('../automation/wa-api');

const PUBLIC = path.join(__dirname, 'public');
const FILES = { '/ops': ['index.html', 'text/html; charset=utf-8'], '/ops/': ['index.html', 'text/html; charset=utf-8'], '/ops/ops.js': ['ops.js', 'application/javascript; charset=utf-8'], '/ops/ops.css': ['ops.css', 'text/css; charset=utf-8'] };
const SESSION_HOURS = 12, REPORT_HOUR_IST = 9;
const safeEqual = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const inr = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');

function createOps({ config, db = null, env = process.env, fetchImpl = globalThis.fetch, now = () => Date.now(), wa = null, social = null }) {
  const tools = createTools({ env, fetchImpl, now });
  const agent = createAgent({ config, tools, fetchImpl, now });
  wa = wa || createWaApi({ env, fetchImpl });
  const attempts = new Map(), sentReports = new Set();
  const key = () => crypto.createHash('sha256').update(`${config.tokenSecret}|ops|${env.OPS_PASSWORD}`).digest();
  const sign = exp => `${exp}.${crypto.createHmac('sha256', key()).update(String(exp)).digest('hex')}`;
  function signedIn(req) {
    const m = /(?:^|;\s*)ops_session=([^;]+)/.exec(req.headers.cookie || '');
    if (!m || !env.OPS_PASSWORD) return false;
    const [exp] = m[1].split('.');
    return Number(exp) > now() && safeEqual(m[1], sign(exp));
  }
  function readJson(req) {
    return new Promise((resolve, reject) => { let s = ''; req.setEncoding('utf8');
      req.on('data', d => { s += d; if (s.length > 100000) { reject(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); } });
      req.on('end', () => { try { resolve(s ? JSON.parse(s) : {}); } catch { reject(Object.assign(new Error('bad json'), { status: 400 })); } }); req.on('error', reject); });
  }

  // ---- daily report ----
  async function buildReport(day) {
    const [sales, stock, bookings] = await Promise.all([
      tools.impl.sales_summary({ from: day, to: day }).catch(e => ({ error: e.message })),
      tools.impl.low_stock({ threshold: 5 }).catch(e => ({ error: e.message })),
      tools.impl.bookings({ days: 1 }).catch(e => ({ error: e.message })),
    ]);
    return {
      day,
      orders: sales.error ? 'n/a' : String(sales.orders),
      sales: sales.error ? 'n/a' : inr(sales.sales),
      average: sales.error ? 'n/a' : inr(sales.averageOrder),
      top: sales.error ? 'n/a' : (sales.topProducts?.[0] ? `${sales.topProducts[0].title} (${sales.topProducts[0].quantity})` : 'none'),
      lowStock: stock.error ? 'n/a' : (stock.count ? `${stock.count} item(s), e.g. ${stock.items.slice(0, 3).map(i => `${i.item} (${i.inStock})`).join(', ')}` : 'none'),
      bookingsToday: bookings.error ? 'n/a' : String(bookings.count),
    };
  }
  async function claimReport(day) {
    const k = `ops-report:${day}`;
    if (db) { const r = await db.query('INSERT INTO automation_sent(key) VALUES($1) ON CONFLICT DO NOTHING', [k]); return r.rowCount > 0; }
    if (sentReports.has(k)) return false; sentReports.add(k); return true;
  }
  async function sendReport(r) {
    const to = String(env.OPS_REPORT_WHATSAPP || '').split(',').map(n => normalizePhone(n)).filter(Boolean);
    for (const phone of to) await wa.template(phone, 'jv_daily_report', [r.day, r.orders, r.sales, r.average, r.top, r.lowStock, r.bookingsToday]);
    return to.length;
  }
  async function reportIfDue() {
    if (!env.OPS_REPORT_WHATSAPP || !wa.configured()) return null;
    const ist = new Date(now() + 5.5 * 3600000);
    if (ist.getUTCHours() < REPORT_HOUR_IST) return null;
    const yesterday = tools.istDate(now() - 86400000);
    if (!(await claimReport(yesterday))) return null;
    try { return await sendReport(await buildReport(yesterday)); }
    catch (error) { if (db) await db.query('DELETE FROM automation_sent WHERE key=$1', [`ops-report:${yesterday}`]).catch(() => {}); else sentReports.delete(`ops-report:${yesterday}`); throw error; }
  }

  async function handle(req, res, url) {
    if (url.pathname !== '/ops' && !url.pathname.startsWith('/ops/')) return false;
    const headers = { 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" };
    const json = (status, body, extra = {}) => { res.writeHead(status, { ...headers, 'Content-Type': 'application/json', ...extra }); res.end(JSON.stringify(body)); return true; };
    if (!env.OPS_PASSWORD) { res.writeHead(404, headers); res.end('Not found'); return true; }
    if (req.method === 'GET' && FILES[url.pathname]) {
      const [file, type] = FILES[url.pathname];
      res.writeHead(200, { ...headers, 'Content-Type': type }); res.end(fs.readFileSync(path.join(PUBLIC, file))); return true;
    }
    if (!url.pathname.startsWith('/ops/api/')) return json(404, { ok: false });
    if (req.method === 'GET' && url.pathname === '/ops/api/me') return json(200, { ok: true, signedIn: signedIn(req), shopify: tools.shopReady(), bookings: Boolean(env.AUTOMATION_SECRET), ai: Boolean(config.geminiApiKey) });
    if (req.method !== 'POST') return json(405, { ok: false });
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    if (req.headers.origin && (() => { try { return new URL(req.headers.origin).host !== host; } catch { return true; } })()) return json(403, { ok: false });
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) return json(415, { ok: false });
    let body; try { body = await readJson(req); } catch (e) { return json(e.status || 400, { ok: false }); }
    if (url.pathname === '/ops/api/login') {
      const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
      const list = (attempts.get(ip) || []).filter(t => now() - t < 15 * 60000);
      if (list.length >= 6) return json(429, { ok: false, error: 'Too many tries. Wait 15 minutes.' });
      if (!safeEqual(crypto.createHash('sha256').update(String(body.password || '')).digest('hex'), crypto.createHash('sha256').update(env.OPS_PASSWORD).digest('hex'))) {
        list.push(now()); attempts.set(ip, list); return json(401, { ok: false, error: 'Wrong password.' });
      }
      const exp = now() + SESSION_HOURS * 3600000;
      return json(200, { ok: true }, { 'Set-Cookie': `ops_session=${sign(exp)}; Path=/ops; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}` });
    }
    if (url.pathname === '/ops/api/logout') return json(200, { ok: true }, { 'Set-Cookie': 'ops_session=; Path=/ops; HttpOnly; Secure; SameSite=Strict; Max-Age=0' });
    if (!signedIn(req)) return json(401, { ok: false, error: 'Please sign in.' });
    if (url.pathname === '/ops/api/ask') {
      const history = Array.isArray(body.history) ? body.history.filter(m => m && typeof m.text === 'string').map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', text: m.text.slice(0, 6000) })) : [];
      if (!history.length || history[history.length - 1].role !== 'user') return json(400, { ok: false });
      try { return json(200, { ok: true, ...(await agent.ask(history)) }); }
      catch (error) { return json(502, { ok: false, error: error.code === 'NOT_CONFIGURED' ? error.message : 'The assistant could not answer right now. Please try again.' }); }
    }
    if (url.pathname.startsWith('/ops/api/social/')) {
      if (!social) return json(404, { ok: false });
      const day = /^\d{4}-\d{2}-\d{2}$/.test(body.day || '') ? body.day : social.istDay();
      try {
        if (url.pathname === '/ops/api/social/get') return json(200, { ok: true, day, connected: social.connected(), mode: env.SOCIAL_MODE === 'auto' ? 'auto' : 'review', post: await social.load(day) });
        if (url.pathname === '/ops/api/social/draft') return json(200, { ok: true, post: await social.draft(day, { force: Boolean(body.force) }) });
        if (url.pathname === '/ops/api/social/save') return json(200, { ok: true, post: await social.editCopy(day, body.copy || {}) });
        if (url.pathname === '/ops/api/social/publish') return json(200, { ok: true, post: await social.publish(day, Array.isArray(body.platforms) ? body.platforms : null) });
      } catch (error) { return json(error.status || 502, { ok: false, error: error.message }); }
      return json(404, { ok: false });
    }
    if (url.pathname === '/ops/api/report') {
      const day = /^\d{4}-\d{2}-\d{2}$/.test(body.day || '') ? body.day : tools.istDate(now() - 86400000);
      const report = await buildReport(day);
      let sent = 0;
      if (body.send) { try { sent = await sendReport(report); } catch (e) { return json(502, { ok: false, report, error: e.message }); } }
      return json(200, { ok: true, report, sent });
    }
    return json(404, { ok: false });
  }

  return { handle, reportIfDue, buildReport, tools, agent };
}

module.exports = { createOps };
