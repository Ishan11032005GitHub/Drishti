'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { calculateTransit } = require('../src/astrology/chart-engine');
const { createSocial } = require('../src/social');
const { liText } = require('../src/social/publishers');
const { skyFacts } = require('../src/social/content');

const ROOT = path.join(__dirname, '..');
const NOW = Date.parse('2026-12-23T02:00:00Z');   // 07:30 IST
const fakeRender = { renderImage: async () => Buffer.from('jpg'), renderVideo: async () => Buffer.from('mp4') };

test('daily facts come from the ephemeris (sidereal)', async () => {
  const f = await skyFacts('2026-12-23', { calculateTransit, rootDir: ROOT });
  assert.match(f.moon.sign, /Vrishabha/);
  assert.strictEqual(f.moon.nakshatra, 'Rohini');
  assert.match(f.moon.nextSign, /Mithuna/);
  assert.match(f.sun, /Dhanu/);
  assert.ok(f.retrograde.includes('Jupiter'));
});

test('LinkedIn reserved characters are escaped', () => {
  assert.strictEqual(liText('Rohini (pada 4) #Jyotish @you'), 'Rohini \\(pada 4\\) \\#Jyotish \\@you');
});

test('draft → edit → publish to every connected platform, each only once', async () => {
  const calls = [];
  const fetchImpl = async (url, o = {}) => {
    calls.push({ url, method: o.method || 'GET', headers: o.headers || {}, body: o.body });
    const ok = (json, headers = {}) => ({ ok: true, status: 200, headers: { get: k => headers[k.toLowerCase()] || null }, text: async () => JSON.stringify(json), json: async () => json });
    if (url.endsWith('/ig1/media')) return ok({ id: 'c1' });
    if (url.includes('/c1?fields=status_code')) return ok({ status_code: 'FINISHED' });
    if (url.endsWith('/ig1/media_publish')) return ok({ id: 'ig-post' });
    if (url === 'https://api.x.com/2/media/upload') return ok({ data: { id: 'm1' } });
    if (url === 'https://api.x.com/2/tweets') return ok({ data: { id: 't1' } });
    if (url.includes('images?action=initializeUpload')) return ok({ value: { uploadUrl: 'https://upload.linkedin.example/u', image: 'urn:li:image:1' } });
    if (url === 'https://upload.linkedin.example/u') return ok({});
    if (url === 'https://api.linkedin.com/rest/posts') return ok({}, { 'x-restli-id': 'urn:li:share:9' });
    if (url === 'https://oauth2.googleapis.com/token') return ok({ access_token: 'yt' });
    if (url.startsWith('https://www.googleapis.com/upload/youtube')) return ok({}, { location: 'https://upload.youtube.example/s' });
    if (url === 'https://upload.youtube.example/s') return ok({ id: 'yt1', status: { privacyStatus: 'private' } });
    throw new Error('unexpected ' + url);
  };
  const env = { IG_USER_ID: 'ig1', IG_ACCESS_TOKEN: 'a', X_API_KEY: 'k', X_API_SECRET: 's', X_ACCESS_TOKEN: 't', X_ACCESS_SECRET: 'ts', LINKEDIN_ACCESS_TOKEN: 'l', LINKEDIN_AUTHOR: 'urn:li:organization:1', YOUTUBE_CLIENT_ID: 'c', YOUTUBE_CLIENT_SECRET: 'cs', YOUTUBE_REFRESH_TOKEN: 'r' };
  const social = createSocial({ config: {}, env, fetchImpl, now: () => NOW, calculateTransit, rootDir: ROOT, render: fakeRender });
  const tick = await social.tickIfDue();
  assert.deepStrictEqual(tick, { draft: 'draft' });
  let post = await social.load('2026-12-23');
  assert.strictEqual(post.copy.writer, 'template');   // no Gemini key → calculated template copy
  post = await social.editCopy('2026-12-23', { x: 'Edited post https://jeevaniti.com/pages/drishti' });
  assert.strictEqual(post.copy.x, 'Edited post https://jeevaniti.com/pages/drishti');
  const out = await social.publish('2026-12-23');
  assert.strictEqual(out.status, 'published');
  assert.deepStrictEqual(Object.fromEntries(Object.entries(out.results).map(([k, v]) => [k, v.id])), { instagram: 'ig-post', x: 't1', linkedin: 'urn:li:share:9', youtube: 'yt1' });
  const igCreate = calls.find(c => c.url.endsWith('/ig1/media'));
  assert.strictEqual(JSON.parse(igCreate.body).image_url, 'https://drishti-2oe9.onrender.com/social/media/2026-12-23.jpg');
  assert.match(calls.find(c => c.url === 'https://api.x.com/2/tweets').headers.Authorization, /^OAuth .*oauth_signature="/);
  assert.strictEqual(JSON.parse(calls.find(c => c.url === 'https://api.x.com/2/tweets').body).media.media_ids[0], 'm1');
  // publishing again posts nothing new
  const before = calls.length;
  await social.publish('2026-12-23');
  assert.strictEqual(calls.length, before);
});

test('media is served publicly for drafts', async () => {
  const social = createSocial({ config: {}, env: { SOCIAL_ENABLED: 'true' }, now: () => NOW, calculateTransit, rootDir: ROOT, render: fakeRender });
  await social.draft('2026-12-23');
  const res = { status: 0, headers: {}, writeHead(s, h) { this.status = s; this.headers = h; }, end(b) { this.body = b; } };
  assert.strictEqual(await social.media({}, res, new URL('http://x/social/media/2026-12-23.jpg')), true);
  assert.strictEqual(res.status, 200); assert.strictEqual(res.headers['Content-Type'], 'image/jpeg');
});
