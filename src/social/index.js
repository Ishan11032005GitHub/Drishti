'use strict';
/* Daily social post pipeline: draft at SOCIAL_DRAFT_HOUR (IST) → team reviews in /ops → publish to every connected
   platform. SOCIAL_MODE=auto publishes by itself at SOCIAL_PUBLISH_HOUR. Media is served publicly at /social/media/. */
const { skyFacts, writeCopy } = require('./content');
const { createPublishers } = require('./publishers');

const PLATFORMS = ['instagram', 'x', 'linkedin', 'youtube'];
const istNow = ms => new Date(ms + 5.5 * 3600000);
const istDay = ms => istNow(ms).toISOString().slice(0, 10);

function createSocial({ config, db = null, env = process.env, fetchImpl = globalThis.fetch, now = () => Date.now(), calculateTransit, rootDir, render = null, publishers = null }) {
  render = render || require('./render');
  publishers = publishers || createPublishers({ env, fetchImpl, publicBase: env.PUBLIC_BASE_URL || 'https://drishti-2oe9.onrender.com' });
  const mem = new Map();
  let busy = null;

  async function load(day, withMedia = false) {
    if (db) {
      const r = await db.query(`SELECT day,data,status,results${withMedia ? ',image,video' : ''} FROM social_posts WHERE day=$1`, [day]);
      if (!r.rows[0]) return null;
      const row = r.rows[0];
      return { day: row.day, ...row.data, status: row.status, results: row.results || {}, ...(withMedia ? { media: { image: row.image, video: row.video } } : {}) };
    }
    const p = mem.get(day); if (!p) return null;
    return withMedia ? p : { ...p, media: undefined };
  }
  async function save(post) {
    const data = { facts: post.facts, copy: post.copy, createdAt: post.createdAt };
    if (db) await db.query(`INSERT INTO social_posts(day,data,image,video,status,results,updated_at) VALUES($1,$2,$3,$4,$5,$6,now())
      ON CONFLICT (day) DO UPDATE SET data=EXCLUDED.data, image=COALESCE(EXCLUDED.image, social_posts.image), video=COALESCE(EXCLUDED.video, social_posts.video), status=EXCLUDED.status, results=EXCLUDED.results, updated_at=now()`,
      [post.day, data, post.media?.image || null, post.media?.video || null, post.status, post.results || {}]);
    else { const old = mem.get(post.day); mem.set(post.day, { ...post, media: post.media || old?.media }); }
  }

  async function draft(day = istDay(now()), { force = false } = {}) {
    if (!force) { const existing = await load(day); if (existing) return existing; }
    const facts = await skyFacts(day, { calculateTransit, rootDir });
    const copy = await writeCopy(facts, { config, fetchImpl });
    const post = { day, facts, copy, createdAt: new Date(now()).toISOString(), status: 'draft', results: {} };
    const image = await render.renderImage(post);
    let video = null; try { video = await render.renderVideo(post); } catch (error) { console.warn('[social] video:', error.message); }
    await save({ ...post, media: { image, video } });
    return post;
  }

  async function editCopy(day, copy) {
    const post = await load(day, true);
    if (!post) throw Object.assign(new Error('No post for that day.'), { status: 404 });
    if (post.status === 'published') throw Object.assign(new Error('Already published.'), { status: 409 });
    for (const k of ['headline', 'insight', 'instagram', 'x', 'linkedin', 'youtubeTitle', 'youtubeDescription']) if (typeof copy[k] === 'string') post.copy[k] = copy[k].slice(0, k === 'instagram' ? 2200 : 3000);
    post.copy.x = post.copy.x.slice(0, 280); post.copy.youtubeTitle = post.copy.youtubeTitle.slice(0, 100);
    const image = await render.renderImage(post);   // headline/insight may have changed
    let video = post.media.video; try { video = await render.renderVideo(post); } catch {}
    await save({ ...post, media: { image, video } });
    return load(day);
  }

  async function publish(day, only = null) {
    const post = await load(day, true);
    if (!post) throw Object.assign(new Error('No post for that day.'), { status: 404 });
    const results = { ...post.results };
    for (const name of PLATFORMS) {
      if (only && !only.includes(name)) continue;
      const pub = publishers[name];
      if (!pub.ready() || results[name]?.ok) continue;
      if (name === 'youtube' && !post.media.video) { results[name] = { ok: false, error: 'No video was rendered.' }; continue; }
      try { results[name] = { ok: true, ...(await pub.publish(post, post.media)), at: new Date(now()).toISOString() }; }
      catch (error) { results[name] = { ok: false, error: error.message.slice(0, 300), at: new Date(now()).toISOString() }; }
    }
    const ready = PLATFORMS.filter(n => publishers[n].ready());
    const status = ready.length && ready.every(n => results[n]?.ok) ? 'published' : Object.values(results).some(r => r.ok) ? 'partial' : post.status;
    await save({ ...post, results, status, media: undefined });
    return { ...post, results, status, media: undefined };
  }

  const connected = () => Object.fromEntries(PLATFORMS.map(n => [n, publishers[n].ready()]));
  const enabled = () => env.SOCIAL_ENABLED === 'true' || PLATFORMS.some(n => publishers[n].ready());

  async function tickIfDue() {
    if (!enabled() || busy) return null;
    const t = istNow(now()), day = istDay(now());
    const draftHour = Number(env.SOCIAL_DRAFT_HOUR || 6), publishHour = Number(env.SOCIAL_PUBLISH_HOUR || 8);
    busy = (async () => {
      let post = await load(day);
      if (!post && t.getUTCHours() >= draftHour) post = await draft(day);
      if (post && env.SOCIAL_MODE === 'auto' && t.getUTCHours() >= publishHour && post.status === 'draft') return { published: (await publish(day)).status };
      return post ? { draft: post.status } : null;
    })();
    try { return await busy; } finally { busy = null; }
  }

  async function media(req, res, url) {
    const m = /^\/social\/media\/(\d{4}-\d{2}-\d{2})\.(jpg|mp4)$/.exec(url.pathname);
    if (!m) return false;
    const post = await load(m[1], true);
    const bytes = post?.media?.[m[2] === 'jpg' ? 'image' : 'video'];
    if (!bytes) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return true; }
    res.writeHead(200, { 'Content-Type': m[2] === 'jpg' ? 'image/jpeg' : 'video/mp4', 'Content-Length': bytes.length, 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'cross-origin' });
    res.end(bytes); return true;
  }

  return { draft, editCopy, publish, load, tickIfDue, media, connected, enabled, istDay: () => istDay(now()) };
}

module.exports = { createSocial, PLATFORMS };
