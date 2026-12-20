'use strict';
/* Encrypted chat summaries for visitors without an account (see migrations/003_device_vault.sql).
   The browser encrypts {title, detail, updatedAt} with AES-GCM using a key that never reaches this server;
   the vault id is a SHA-256 of that key. The server stores ciphertext only and cannot read it. */
const ORIGINS = new Set(['https://drishti-2oe9.onrender.com', 'https://drishti-western.onrender.com', 'http://localhost:8081', 'http://localhost:8082']);
const VID = /^[0-9a-f]{64}$/, CID = /^[A-Za-z0-9-]{8,80}$/, B64 = /^[A-Za-z0-9+/=_-]+$/;
const MAX_ITEMS = 300, MAX_DATA = 6000;

function cors(req, res) {
  const origin = String(req.headers.origin || '');
  if (ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
}

function createDeviceVault({ db, readJson, json }) {
  let lastSweep = 0;
  return async function handle(req, res, url) {
    if (!url.pathname.startsWith('/api/vault/')) return false;
    cors(req, res);
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return true; }
    if (!db) return json(res, 503, { ok: false, error: 'Vault storage unavailable.' });
    const parts = url.pathname.slice('/api/vault/'.length).split('/');
    const vid = parts[0], cid = parts[1];
    if (!VID.test(vid || '') || parts.length > 2 || (parts.length === 2 && !CID.test(cid || ''))) return json(res, 400, { ok: false, error: 'Bad vault path.' });
    try {
      if (req.method === 'GET' && !cid) {
        const r = await db.query('SELECT chat_id, mode, iv, data, updated_at FROM device_vault WHERE vault_id=$1 ORDER BY updated_at DESC LIMIT $2', [vid, MAX_ITEMS]);
        return json(res, 200, { ok: true, items: r.rows.map(x => ({ id: x.chat_id, mode: x.mode, iv: x.iv, data: x.data, updatedAt: x.updated_at })) });
      }
      if (req.method === 'PUT' && cid) {
        const b = await readJson(req);
        const mode = b && (b.mode === 'western' ? 'western' : b.mode === 'vedic' ? 'vedic' : '');
        if (!mode || typeof b.iv !== 'string' || typeof b.data !== 'string' || b.iv.length > 40 || b.data.length > MAX_DATA || !B64.test(b.iv) || !B64.test(b.data)) return json(res, 422, { ok: false, error: 'Bad vault item.' });
        await db.query('INSERT INTO device_vault(vault_id,chat_id,mode,iv,data,updated_at) VALUES($1,$2,$3,$4,$5,now()) ON CONFLICT (vault_id,chat_id) DO UPDATE SET mode=EXCLUDED.mode, iv=EXCLUDED.iv, data=EXCLUDED.data, updated_at=now()', [vid, cid, mode, b.iv, b.data]);
        await db.query('DELETE FROM device_vault WHERE vault_id=$1 AND chat_id IN (SELECT chat_id FROM device_vault WHERE vault_id=$1 ORDER BY updated_at DESC OFFSET $2)', [vid, MAX_ITEMS]);
        if (Date.now() - lastSweep > 6 * 3600e3) { lastSweep = Date.now(); db.query("DELETE FROM device_vault WHERE updated_at < now() - interval '365 days'").catch(() => {}); }
        return json(res, 200, { ok: true });
      }
      if (req.method === 'DELETE') {
        if (cid) await db.query('DELETE FROM device_vault WHERE vault_id=$1 AND chat_id=$2', [vid, cid]);
        else await db.query('DELETE FROM device_vault WHERE vault_id=$1', [vid]);
        return json(res, 200, { ok: true });
      }
      return json(res, 405, { ok: false, error: 'Method not allowed.' });
    } catch (error) {
      return json(res, error.statusCode || 500, { ok: false, error: 'Vault request failed.' });
    }
  };
}
module.exports = { createDeviceVault };
