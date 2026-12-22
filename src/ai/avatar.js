'use strict';
/* Real-time neural avatar for the video call (Simli, audio passthrough).
   Gemini stays the voice and brain: the browser forwards Gemini's audio to Simli, Simli returns the face video
   with that audio in sync. This module only creates the faces and mints short-lived session tokens.
   AVATAR_PROVIDER=off (the default) disables everything and the call uses the built-in mesh face. */
const fs = require('fs');
const path = require('path');

const PERSONAS = new Set(['dev', 'gauri']);
const SIMLI = 'https://api.simli.ai';
const WINDOW_MS = 10 * 60 * 1000, MAX_PER_WINDOW = 8;

function readConfig(env = process.env) {
  const provider = String(env.AVATAR_PROVIDER || 'off').trim().toLowerCase();
  const num = (v, d, lo, hi) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(hi, Math.max(lo, n)) : d; };
  return {
    provider: provider === 'simli' ? 'simli' : 'off',
    apiKey: String(env.AVATAR_API_KEY || '').trim(),
    maxMinutes: num(env.AVATAR_MAX_MINUTES, 10, 1, 60),
    dailyMinutes: num(env.AVATAR_DAILY_MINUTES, 60, 1, 100000),
    faceOverride: { dev: String(env.SIMLI_FACE_DEV || '').trim(), gauri: String(env.SIMLI_FACE_GAURI || '').trim() },
  };
}

function createAvatar({ db, readJson, json, fetchImpl = globalThis.fetch, env = process.env, now = () => Date.now(), facesDir = path.join(__dirname, '../../faces/avatar') }) {
  const hits = new Map();          // ip -> [timestamps]
  const sessions = new Map();      // id -> { reserved, at }
  const faceCache = new Map();     // persona -> face id
  const creating = new Map();      // persona -> promise
  let day = '', usedSeconds = 0;

  function today() { return new Date(now()).toISOString().slice(0, 10); }
  function budgetLeft(cfg) { const d = today(); if (d !== day) { day = d; usedSeconds = 0; } return cfg.dailyMinutes * 60 - usedSeconds; }
  function limited(ip) {
    const t = now(), list = (hits.get(ip) || []).filter(x => t - x < WINDOW_MS);
    list.push(t); hits.set(ip, list);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.some(x => t - x < WINDOW_MS)) hits.delete(k);
    return list.length > MAX_PER_WINDOW;
  }

  async function storedFace(persona) {
    if (faceCache.has(persona)) return faceCache.get(persona);
    if (!db) return '';
    try { const r = await db.query('SELECT face_id FROM avatar_faces WHERE provider=$1 AND persona=$2', ['simli', persona]); const id = r.rows[0] && r.rows[0].face_id || ''; if (id) faceCache.set(persona, id); return id; }
    catch { return ''; }
  }
  // Create the face once from our own portrait; Simli builds it in the background.
  function createFace(cfg, persona) {
    if (creating.has(persona)) return creating.get(persona);
    const job = (async () => {
      const file = path.join(facesDir, `${persona}.jpg`);
      const form = new FormData();
      form.append('image', new Blob([fs.readFileSync(file)], { type: 'image/jpeg' }), `${persona}.jpg`);
      const res = await fetchImpl(`${SIMLI}/faces/trinity?face_name=${encodeURIComponent('jeevan-niti-' + persona)}`, { method: 'POST', headers: { 'x-simli-api-key': cfg.apiKey }, body: form, signal: AbortSignal.timeout(30000) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.face_id) throw new Error(`face create ${res.status}`);
      faceCache.set(persona, body.face_id);
      if (db) await db.query('INSERT INTO avatar_faces(provider,persona,face_id) VALUES($1,$2,$3) ON CONFLICT (provider,persona) DO UPDATE SET face_id=EXCLUDED.face_id, created_at=now()', ['simli', persona, body.face_id]).catch(() => {});
      console.log(`[avatar] Simli face for ${persona} queued: ${body.face_id}`);
      return body.face_id;
    })().finally(() => creating.delete(persona));
    creating.set(persona, job);
    job.catch(e => console.warn('[avatar] face creation failed:', e.message));
    return job;
  }
  async function faceFor(cfg, persona) {
    return cfg.faceOverride[persona] || await storedFace(persona) || '';
  }

  async function mint(req, res) {
    const cfg = readConfig(env);
    if (cfg.provider === 'off' || !cfg.apiKey) return json(res, 200, { ok: false, enabled: false });
    const ip = String(req.socket && req.socket.remoteAddress || '');
    if (limited(ip)) return json(res, 429, { ok: false, enabled: true, error: 'Too many video calls. Try again shortly.' });
    const body = await readJson(req).catch(() => ({}));
    const persona = String(body && body.persona || '');
    if (!PERSONAS.has(persona)) return json(res, 422, { ok: false, enabled: true, error: 'Unknown astrologer.' });
    const left = budgetLeft(cfg);
    if (left < 60) return json(res, 200, { ok: false, enabled: true, reason: 'daily-limit' });
    const faceId = await faceFor(cfg, persona);
    if (!faceId) { createFace(cfg, persona).catch(() => {}); return json(res, 200, { ok: false, enabled: true, reason: 'face-preparing' }); }
    const maxSeconds = Math.floor(Math.min(cfg.maxMinutes * 60, left));
    let upstream, data;
    try {
      upstream = await fetchImpl(`${SIMLI}/compose/token`, { method: 'POST', headers: { 'x-simli-api-key': cfg.apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ faceId, handleSilence: true, maxSessionLength: maxSeconds, maxIdleTime: 60 }), signal: AbortSignal.timeout(8000) });
      data = await upstream.json().catch(() => ({}));
    } catch { return json(res, 200, { ok: false, enabled: true, reason: 'provider-unreachable' }); }
    if (!upstream.ok || !data.session_token) {
      // A face still being built, or removed on Simli's side: fall back to the mesh face for this call.
      if (upstream.status === 403 || upstream.status === 410) { faceCache.delete(persona); if (db) db.query('DELETE FROM avatar_faces WHERE provider=$1 AND persona=$2', ['simli', persona]).catch(() => {}); }
      return json(res, 200, { ok: false, enabled: true, reason: 'face-not-ready' });
    }
    const id = `${now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    usedSeconds += maxSeconds; sessions.set(id, { reserved: maxSeconds, at: now() });
    for (const [k, v] of sessions) if (now() - v.at > 3 * 3600 * 1000) sessions.delete(k);
    return json(res, 200, { ok: true, enabled: true, provider: 'simli', token: data.session_token, session: id, maxSeconds });
  }

  // The browser reports how long the avatar actually ran, so unused reserved minutes return to the daily budget.
  async function end(req, res) {
    const body = await readJson(req).catch(() => ({}));
    const s = sessions.get(String(body && body.session || ''));
    if (s) { sessions.delete(String(body.session)); const used = Math.max(0, Math.min(s.reserved, Math.round(Number(body.seconds) || 0))); usedSeconds = Math.max(0, usedSeconds - (s.reserved - used)); }
    return json(res, 200, { ok: true });
  }

  return async function handle(req, res, url) {
    if (req.method === 'POST' && url.pathname === '/api/avatar/token') return mint(req, res);
    if (req.method === 'POST' && url.pathname === '/api/avatar/end') return end(req, res);
    return false;
  };
}

module.exports = { createAvatar, readConfig, PERSONAS };
