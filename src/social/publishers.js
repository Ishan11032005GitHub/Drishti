'use strict';
/* Publishers for Instagram (Graph API), X (API v2, OAuth 1.0a user context), LinkedIn (Posts API) and YouTube (Data API v3).
   Each is on only when its credentials are set. */
const crypto = require('crypto');

const enc = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
async function jsonOrThrow(res, label) {
  const text = await res.text(); let body = {}; try { body = text ? JSON.parse(text) : {}; } catch { body = { raw: text.slice(0, 200) }; }
  if (!res.ok) throw new Error(`${label} ${res.status}: ${JSON.stringify(body.error || body.errors || body.detail || body).slice(0, 300)}`);
  return body;
}

function oauth1Header(method, url, { consumerKey, consumerSecret, token, tokenSecret }, extra = {}, fixed = {}) {
  const params = { oauth_consumer_key: consumerKey, oauth_nonce: fixed.nonce || crypto.randomBytes(16).toString('hex'), oauth_signature_method: 'HMAC-SHA1', oauth_timestamp: fixed.timestamp || String(Math.floor(Date.now() / 1000)), oauth_token: token, oauth_version: '1.0' };
  const u = new URL(url), all = { ...params, ...extra };
  u.searchParams.forEach((v, k) => { all[k] = v; });
  const base = [method.toUpperCase(), enc(u.origin + u.pathname), enc(Object.keys(all).sort().map(k => `${enc(k)}=${enc(all[k])}`).join('&'))].join('&');
  params.oauth_signature = crypto.createHmac('sha1', `${enc(consumerSecret)}&${enc(tokenSecret)}`).update(base).digest('base64');
  return 'OAuth ' + Object.keys(params).sort().map(k => `${enc(k)}="${enc(params[k])}"`).join(', ');
}

// LinkedIn "little text": reserved characters must be escaped.
const liText = s => String(s).replace(/[\\|{}@[\]()<>#*_~]/g, c => '\\' + c);

function createPublishers({ env = process.env, fetchImpl = globalThis.fetch, publicBase = 'https://drishti-2oe9.onrender.com' } = {}) {
  const graph = `https://graph.facebook.com/${/^v\d+\.\d+$/.test(env.META_GRAPH_VERSION || '') ? env.META_GRAPH_VERSION : 'v26.0'}`;
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  const instagram = {
    ready: () => Boolean(env.IG_USER_ID && env.IG_ACCESS_TOKEN),
    async publish(post) {
      const auth = { Authorization: `Bearer ${env.IG_ACCESS_TOKEN}` };
      const created = await jsonOrThrow(await fetchImpl(`${graph}/${env.IG_USER_ID}/media`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ image_url: `${publicBase}/social/media/${post.day}.jpg`, caption: post.copy.instagram.slice(0, 2200) }), signal: AbortSignal.timeout(60000) }), 'Instagram media');
      for (let i = 0; i < 10; i += 1) {   // wait until Instagram has fetched the image
        const s = await jsonOrThrow(await fetchImpl(`${graph}/${created.id}?fields=status_code`, { headers: auth, signal: AbortSignal.timeout(20000) }), 'Instagram status');
        if (!s.status_code || s.status_code === 'FINISHED') break;
        if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Error(`Instagram container ${s.status_code}`);
        await sleep(3000);
      }
      const done = await jsonOrThrow(await fetchImpl(`${graph}/${env.IG_USER_ID}/media_publish`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ creation_id: created.id }), signal: AbortSignal.timeout(60000) }), 'Instagram publish');
      return { id: done.id };
    },
  };

  const x = {
    ready: () => Boolean(env.X_API_KEY && env.X_API_SECRET && env.X_ACCESS_TOKEN && env.X_ACCESS_SECRET),
    async publish(post, media) {
      const creds = { consumerKey: env.X_API_KEY, consumerSecret: env.X_API_SECRET, token: env.X_ACCESS_TOKEN, tokenSecret: env.X_ACCESS_SECRET };
      const uploadUrl = 'https://api.x.com/2/media/upload';
      const form = new FormData();
      form.append('media', new Blob([media.image], { type: 'image/jpeg' }), `${post.day}.jpg`);
      form.append('media_category', 'tweet_image');
      const up = await jsonOrThrow(await fetchImpl(uploadUrl, { method: 'POST', headers: { Authorization: oauth1Header('POST', uploadUrl, creds) }, body: form, signal: AbortSignal.timeout(60000) }), 'X media');
      const mediaId = up.data?.id || up.media_id_string;
      const tweetUrl = 'https://api.x.com/2/tweets';
      const t = await jsonOrThrow(await fetchImpl(tweetUrl, { method: 'POST', headers: { Authorization: oauth1Header('POST', tweetUrl, creds), 'Content-Type': 'application/json' }, body: JSON.stringify({ text: post.copy.x.slice(0, 280), ...(mediaId ? { media: { media_ids: [String(mediaId)] } } : {}) }), signal: AbortSignal.timeout(30000) }), 'X post');
      return { id: t.data?.id };
    },
  };

  const linkedin = {
    ready: () => Boolean(env.LINKEDIN_ACCESS_TOKEN && env.LINKEDIN_AUTHOR),
    async publish(post, media) {
      const headers = { Authorization: `Bearer ${env.LINKEDIN_ACCESS_TOKEN}`, 'LinkedIn-Version': env.LINKEDIN_VERSION || '202610', 'X-Restli-Protocol-Version': '2.0.0', 'Content-Type': 'application/json' };
      const init = await jsonOrThrow(await fetchImpl('https://api.linkedin.com/rest/images?action=initializeUpload', { method: 'POST', headers, body: JSON.stringify({ initializeUploadRequest: { owner: env.LINKEDIN_AUTHOR } }), signal: AbortSignal.timeout(30000) }), 'LinkedIn image');
      const put = await fetchImpl(init.value.uploadUrl, { method: 'PUT', headers: { Authorization: headers.Authorization, 'Content-Type': 'image/jpeg' }, body: media.image, signal: AbortSignal.timeout(60000) });
      if (!put.ok) throw new Error(`LinkedIn upload ${put.status}`);
      const res = await fetchImpl('https://api.linkedin.com/rest/posts', { method: 'POST', headers, body: JSON.stringify({ author: env.LINKEDIN_AUTHOR, commentary: liText(post.copy.linkedin).slice(0, 3000), visibility: 'PUBLIC', distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] }, content: { media: { id: init.value.image, altText: `Today's Vedic sky: Moon in ${post.facts.moon.sign}, ${post.facts.moon.nakshatra} nakshatra` } }, lifecycleState: 'PUBLISHED', isReshareDisabledByAuthor: false }), signal: AbortSignal.timeout(30000) });
      if (!res.ok) await jsonOrThrow(res, 'LinkedIn post');
      return { id: res.headers.get('x-restli-id') || res.headers.get('x-linkedin-id') || '' };
    },
  };

  const youtube = {
    ready: () => Boolean(env.YOUTUBE_CLIENT_ID && env.YOUTUBE_CLIENT_SECRET && env.YOUTUBE_REFRESH_TOKEN),
    async publish(post, media) {
      const tok = await jsonOrThrow(await fetchImpl('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: env.YOUTUBE_CLIENT_ID, client_secret: env.YOUTUBE_CLIENT_SECRET, refresh_token: env.YOUTUBE_REFRESH_TOKEN, grant_type: 'refresh_token' }), signal: AbortSignal.timeout(20000) }), 'YouTube token');
      const meta = { snippet: { title: post.copy.youtubeTitle.slice(0, 100), description: post.copy.youtubeDescription.slice(0, 4900), tags: ['Vedic astrology', 'Jyotish', 'gochar', post.facts.moon.nakshatra, 'Jeevan Niti', 'Shorts'], categoryId: '22', defaultLanguage: 'en' }, status: { privacyStatus: env.YOUTUBE_PRIVACY || 'public', selfDeclaredMadeForKids: false } };
      const start = await fetchImpl('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', { method: 'POST', headers: { Authorization: `Bearer ${tok.access_token}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'video/mp4', 'X-Upload-Content-Length': String(media.video.length) }, body: JSON.stringify(meta), signal: AbortSignal.timeout(30000) });
      if (!start.ok) await jsonOrThrow(start, 'YouTube start');
      const done = await jsonOrThrow(await fetchImpl(start.headers.get('location'), { method: 'PUT', headers: { Authorization: `Bearer ${tok.access_token}`, 'Content-Type': 'video/mp4' }, body: media.video, signal: AbortSignal.timeout(180000) }), 'YouTube upload');
      return { id: done.id, privacy: done.status?.privacyStatus };
    },
  };

  return { instagram, x, linkedin, youtube };
}

module.exports = { createPublishers, oauth1Header, liText };
