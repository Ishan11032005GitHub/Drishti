'use strict';
/* WhatsApp Cloud API channel for Drishti (Vedic). Each WhatsApp number gets its own conversation, handled by the
   same flow as the web chat (conversation.js). Off until WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID,
   WHATSAPP_VERIFY_TOKEN and WHATSAPP_APP_SECRET are set. Phone numbers are stored only as salted hashes. */
const crypto = require('crypto');

const MAX_BODY = 1024 * 1024, MAX_TEXT = 3900, PER_USER_LIMIT = 20, WINDOW_MS = 10 * 60 * 1000, RETENTION_DAYS = 90;
const RESET = /^\s*(?:reset|restart|new chat|start over|naya|nayi baat)\s*[.!]?\s*$/i;
const STOP = /^\s*(?:stop|unsubscribe|band karo)\s*[.!]?\s*$/i, START = /^\s*(?:start|subscribe)\s*[.!]?\s*$/i;
const FORGET = /^\s*(?:delete my data|forget me|delete my details|mera data delete karo)\s*[.!]?\s*$/i;
const NOT_TEXT = 'Please type your question or send it as a voice note. I can’t read images, videos or files here.';
const NOT_HEARD = 'I couldn’t make out that voice note. Please send it again, or type your question.';
const MAX_AUDIO = 15 * 1024 * 1024;
const BUSY = 'You are sending messages faster than I can answer. Please wait a few minutes and try again.';

function readConfig(env = process.env) {
  const c = { token: String(env.WHATSAPP_TOKEN || '').trim(), phoneId: String(env.WHATSAPP_PHONE_NUMBER_ID || '').trim(),
    verifyToken: String(env.WHATSAPP_VERIFY_TOKEN || '').trim(), appSecret: String(env.WHATSAPP_APP_SECRET || '').trim(),
    version: /^v\d+\.\d+$/.test(String(env.WHATSAPP_GRAPH_VERSION || '')) ? env.WHATSAPP_GRAPH_VERSION : 'v26.0' };
  c.enabled = Boolean(c.token && c.phoneId && c.verifyToken && c.appSecret);
  return c;
}

// Drishti writes Markdown for the web chat; WhatsApp has its own lighter formatting.
function toWhatsApp(text) {
  return String(text || '')
    .replace(/\r/g, '')
    .replace(/^#{1,6}\s+(.+)$/gm, '*$1*')
    .replace(/\*\*([^*\n]+)\*\*/g, '*$1*')
    .replace(/__([^_\n]+)__/g, '_$1_')
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, (m, label, url) => (label.trim() === url ? url : `${label.trim()}: ${url}`))
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
function chunks(text) {
  const out = []; let rest = text;
  while (rest.length > MAX_TEXT) {
    let cut = rest.lastIndexOf('\n\n', MAX_TEXT); if (cut < MAX_TEXT / 2) cut = rest.lastIndexOf('\n', MAX_TEXT); if (cut < MAX_TEXT / 2) cut = rest.lastIndexOf(' ', MAX_TEXT); if (cut < 1) cut = MAX_TEXT;
    out.push(rest.slice(0, cut).trim()); rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

function createWhatsApp({ engine, db, env = process.env, fetchImpl = globalThis.fetch, transcribe = null, journeys = null }) {
  const memory = new Map(), seen = new Map(), queues = new Map(), hits = new Map();
  const salt = () => readConfig(env).appSecret;
  const keyFor = wa => crypto.createHash('sha256').update(`${salt()}|${wa}`).digest('hex');

  async function load(key) {
    if (memory.has(key)) return memory.get(key);
    if (db) { try { const r = await db.query('SELECT data FROM whatsapp_conversations WHERE id=$1', [key]); if (r.rows[0]) { memory.set(key, r.rows[0].data); return r.rows[0].data; } } catch (e) { console.warn('[whatsapp] load failed:', e.message); } }
    return null;
  }
  async function save(key, c) {
    memory.set(key, c);
    if (memory.size > 500) memory.delete(memory.keys().next().value);
    if (db) await db.query('INSERT INTO whatsapp_conversations(id,data,updated_at) VALUES($1,$2,now()) ON CONFLICT (id) DO UPDATE SET data=EXCLUDED.data, updated_at=now()', [key, c]).catch(e => console.warn('[whatsapp] save failed:', e.message));
  }
  async function forget(key) {
    memory.delete(key);
    if (db) await db.query('DELETE FROM whatsapp_conversations WHERE id=$1', [key]).catch(() => {});
  }
  if (db) setTimeout(() => db.query(`DELETE FROM whatsapp_conversations WHERE updated_at < now() - interval '${RETENTION_DAYS} days'`).catch(() => {}), 30000).unref?.();

  async function graph(body) {
    const cfg = readConfig(env);
    const res = await fetchImpl(`https://graph.facebook.com/${cfg.version}/${cfg.phoneId}/messages`, { method: 'POST', headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', ...body }), signal: AbortSignal.timeout(15000) });
    if (!res.ok) { const detail = await res.text().catch(() => ''); throw new Error(`WhatsApp send ${res.status} ${detail.slice(0, 200)}`); }
    return res.json().catch(() => ({}));
  }
  async function downloadMedia(mediaId) {
    const cfg = readConfig(env), auth = { Authorization: `Bearer ${cfg.token}` };
    const meta = await fetchImpl(`https://graph.facebook.com/${cfg.version}/${encodeURIComponent(mediaId)}`, { headers: auth, signal: AbortSignal.timeout(15000) });
    if (!meta.ok) throw new Error(`WhatsApp media ${meta.status}`);
    const info = await meta.json();
    if (!info.url || !/^https:\/\//.test(info.url)) throw new Error('WhatsApp media has no URL');
    if (Number(info.file_size) > MAX_AUDIO) throw new Error('Voice note too large');
    const file = await fetchImpl(info.url, { headers: auth, signal: AbortSignal.timeout(30000) });
    if (!file.ok) throw new Error(`WhatsApp media download ${file.status}`);
    const data = Buffer.from(await file.arrayBuffer());
    if (data.length > MAX_AUDIO) throw new Error('Voice note too large');
    return { data, mimeType: info.mime_type || file.headers?.get?.('content-type') || 'audio/ogg' };
  }
  // A voice note becomes text, then follows exactly the same path as a typed message.
  async function messageText(m) {
    if (m.type === 'text') return String(m.text?.body || '');
    if (m.type === 'audio' && m.audio?.id && transcribe) {
      typing(m.id);
      try { const { data, mimeType } = await downloadMedia(m.audio.id); return await transcribe(data, mimeType); }
      catch (error) { console.warn('[whatsapp] voice note failed:', error.message); return ''; }
    }
    if ((m.type === 'image' || m.type === 'video' || m.type === 'document') && m[m.type]?.caption) return String(m[m.type].caption);
    return null;
  }
  const typing = id => graph({ status: 'read', message_id: id, typing_indicator: { type: 'text' } }).catch(() => {});
  async function reply(to, text) { for (const part of chunks(toWhatsApp(text))) await graph({ recipient_type: 'individual', to, type: 'text', text: { preview_url: false, body: part } }); }

  function limited(key) {
    const t = Date.now(), list = (hits.get(key) || []).filter(x => t - x < WINDOW_MS); list.push(t); hits.set(key, list);
    return list.length > PER_USER_LIMIT;
  }

  async function handleMessage(m) {
    const from = String(m.from || ''), key = keyFor(from);
    if (!/^\d{6,16}$/.test(from)) return;
    if (limited(key)) { if ((hits.get(key) || []).length === PER_USER_LIMIT + 1) await reply(from, BUSY); return; }
    const raw = await messageText(m);
    if (raw === null) { await reply(from, NOT_TEXT); return; }
    if (!raw.trim()) { await reply(from, m.type === 'audio' ? NOT_HEARD : NOT_TEXT); return; }
    const text = raw.slice(0, 2000);
    if (journeys && STOP.test(text)) { await journeys.setOptOut(from, true); await reply(from, 'You won’t get reminder or offer messages from Jeevan Niti any more. Order and booking updates still arrive. Send START to turn reminders back on.'); return; }
    if (journeys && START.test(text)) { await journeys.setOptOut(from, false); await reply(from, 'Reminders are back on. You can ask Drishti anything here.'); return; }
    if (FORGET.test(text)) { await forget(key); await reply(from, 'Done. I have deleted your birth details and this conversation from Drishti. Send a message any time to start again.'); return; }
    let c = (!RESET.test(text) && await load(key)) || engine.newConversation();
    if (RESET.test(text)) { await save(key, c); await reply(from, 'Started a fresh conversation. Tell me what is on your mind, or send your name, date, time and place of birth for a Kundli.'); return; }
    typing(m.id);
    const keepTyping = setInterval(() => typing(m.id), 20000);
    try {
      const replies = await engine.respond(c, text);
      await save(key, c);
      for (const r of replies) await reply(from, r);
      if (journeys) journeys.onDrishtiTurn({ phone: from, conversationKey: key.slice(0, 32), userTurns: (c.session?.turns || []).filter(t => t.role === 'user').length,
        recommended: (c.session?.turns || []).some(t => t.role === 'guide' && /jeevaniti\.com\/pages\/astrologer/i.test(t.text || '')), name: c.state?.name }).catch(e => console.warn('[whatsapp] follow-up:', e.message));
    } finally { clearInterval(keepTyping); }
  }

  // One message at a time per person, in the order they were sent.
  function enqueue(m) {
    const key = String(m.from || '');
    const prev = queues.get(key) || Promise.resolve();
    const next = prev.then(() => handleMessage(m)).catch(e => console.error('[whatsapp] message failed:', e.message));
    queues.set(key, next);
    next.finally(() => { if (queues.get(key) === next) queues.delete(key); });
  }

  function readRaw(req) {
    return new Promise((resolve, reject) => {
      const parts = []; let size = 0;
      req.on('data', d => { size += d.length; if (size > MAX_BODY) { reject(Object.assign(new Error('too large'), { statusCode: 413 })); req.destroy(); } else parts.push(d); });
      req.on('end', () => resolve(Buffer.concat(parts))); req.on('error', reject);
    });
  }
  function validSignature(raw, header, secret) {
    const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex');
    const a = Buffer.from(String(header || '')), b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  return async function handle(req, res, url) {
    if (url.pathname !== '/api/whatsapp/webhook') return false;
    const cfg = readConfig(env);
    const send = (status, body, type = 'application/json') => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(type === 'application/json' ? JSON.stringify(body) : body); return true; };
    if (!cfg.enabled) return send(404, { ok: false, error: 'WhatsApp is not configured.' });
    if (req.method === 'GET') {
      const mode = url.searchParams.get('hub.mode'), token = url.searchParams.get('hub.verify_token'), challenge = url.searchParams.get('hub.challenge') || '';
      const a = Buffer.from(String(token || '')), b = Buffer.from(cfg.verifyToken);
      if (mode === 'subscribe' && a.length === b.length && crypto.timingSafeEqual(a, b) && /^[\w-]{1,200}$/.test(challenge)) return send(200, challenge, 'text/plain');
      return send(403, { ok: false });
    }
    if (req.method !== 'POST') return send(405, { ok: false });
    let raw;
    try { raw = await readRaw(req); } catch (e) { return send(e.statusCode || 400, { ok: false }); }
    if (!validSignature(raw, req.headers['x-hub-signature-256'], cfg.appSecret)) return send(401, { ok: false });
    let body; try { body = JSON.parse(raw.toString('utf8')); } catch { return send(400, { ok: false }); }
    send(200, { ok: true });   // acknowledge at once; Meta retries slow webhooks
    for (const entry of body.entry || []) for (const change of entry.changes || []) {
      const value = change.value || {};
      if (value.metadata?.phone_number_id && String(value.metadata.phone_number_id) !== cfg.phoneId) continue;
      for (const m of value.messages || []) {
        if (!m.id || seen.has(m.id)) continue;
        seen.set(m.id, Date.now()); if (seen.size > 5000) seen.delete(seen.keys().next().value);
        enqueue(m);
      }
    }
    return true;
  };
}

module.exports = { createWhatsApp, readConfig, toWhatsApp, chunks };
