'use strict';
/* Homepage "Search by photo → Kundli chart": reads the birth details printed on a photographed Kundli
   so the Drishti chat can start with them. The photo is used for this one request and not stored. */
const ORIGINS = new Set(['https://jeevaniti.com', 'https://www.jeevaniti.com']);
const MAX_BYTES = 6 * 1024 * 1024, WINDOW_MS = 10 * 60 * 1000, PER_IP = 6;
const hits = new Map();
const SCHEMA = { type: 'object', properties: {
  found: { type: 'boolean' }, name: { type: 'string' }, dateOfBirth: { type: 'string', description: 'YYYY-MM-DD, empty if not visible' },
  timeOfBirth: { type: 'string', description: '24-hour HH:MM, empty if not visible' }, placeOfBirth: { type: 'string', description: 'city, state or country, empty if not visible' },
}, required: ['found', 'name', 'dateOfBirth', 'timeOfBirth', 'placeOfBirth'] };
const PROMPT = 'This image should be a photo of a Vedic birth chart (Kundli / Janam Patri). Read ONLY the birth details printed on it: the native\'s name, date of birth, time of birth and place of birth. Do not guess or infer anything that is not written. If it is not a Kundli or no birth details are legible, set found to false and leave the fields empty.';

function allowed(origin) { return ORIGINS.has(origin) || /^https:\/\/[a-z0-9-]+\.(?:myshopify\.com|shopifypreview\.com)$/.test(origin || ''); }

function createKundliPhoto({ config, fetchImpl = globalThis.fetch }) {
  return async function handle(req, res, url) {
    if (url.pathname !== '/api/kundli-photo') return false;
    const origin = req.headers.origin || '';
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin' };
    if (allowed(origin)) Object.assign(headers, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' });
    const send = (status, body) => { res.writeHead(status, headers); res.end(JSON.stringify(body)); return true; };
    if (req.method === 'OPTIONS') { res.writeHead(allowed(origin) ? 204 : 403, headers); res.end(); return true; }
    if (req.method !== 'POST') return send(405, { ok: false });
    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
    const now = Date.now(), list = (hits.get(ip) || []).filter(t => now - t < WINDOW_MS);
    if (list.length >= PER_IP) return send(429, { ok: false, error: 'Too many photos. Please try again in a few minutes.' });
    list.push(now); hits.set(ip, list); if (hits.size > 5000) hits.delete(hits.keys().next().value);
    const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (!/^image\/(?:jpeg|png|webp|heic|heif)$/.test(type)) return send(415, { ok: false, error: 'Please send a JPEG, PNG, WebP or HEIC photo.' });
    let image;
    try {
      image = await new Promise((resolve, reject) => { const parts = []; let size = 0;
        req.on('data', d => { size += d.length; if (size > MAX_BYTES) { reject(Object.assign(new Error('Photo is too large (max 6 MB).'), { status: 413 })); req.destroy(); } else parts.push(d); });
        req.on('end', () => resolve(Buffer.concat(parts))); req.on('error', reject); });
    } catch (error) { return send(error.status || 400, { ok: false, error: error.message }); }
    if (!image.length) return send(400, { ok: false, error: 'No photo received.' });
    if (!config.geminiApiKey) return send(503, { ok: false, error: 'Photo reading is not available right now.' });
    try {
      const response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${config.geminiModel}:generateContent`, {
        method: 'POST', signal: AbortSignal.timeout(40000), headers: { 'x-goog-api-key': config.geminiApiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: PROMPT }, { inline_data: { mime_type: type, data: image.toString('base64') } }] }], generationConfig: { temperature: 0, responseMimeType: 'application/json', responseJsonSchema: SCHEMA } }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error?.message || `Gemini ${response.status}`);
      const out = JSON.parse((body.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('') || '{}');
      const clean = v => String(v || '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
      const details = { name: clean(out.name), dob: /^\d{4}-\d{2}-\d{2}$/.test(out.dateOfBirth) ? out.dateOfBirth : '', time: /^\d{1,2}:\d{2}$/.test(out.timeOfBirth) ? out.timeOfBirth : '', place: clean(out.placeOfBirth) };
      if (!out.found || !details.dob) return send(200, { ok: true, found: false });
      const message = ['Please make my Kundli.', details.name && `Name: ${details.name}.`, `Date of birth: ${details.dob}.`, details.time && `Time of birth: ${details.time}.`, details.place && `Place of birth: ${details.place}.`].filter(Boolean).join(' ');
      return send(200, { ok: true, found: true, details, message });
    } catch (error) {
      console.warn('[kundli-photo]', error.message);
      return send(502, { ok: false, error: 'Could not read the photo right now. Please try again.' });
    }
  };
}
module.exports = { createKundliPhoto };
