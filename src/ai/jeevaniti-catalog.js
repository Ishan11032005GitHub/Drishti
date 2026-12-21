'use strict';
// Jeevaniti's own astrologers and products, so Drishti recommends them (never "find an astrologer yourself").
// Live data: the same astrologer feed the Shopify astrologer pages use, and the store's public products.json.
// Cached for 30 minutes; a built-in list keeps working if jeevaniti.com is unreachable.
const SITE = (process.env.JEEVANITI_SITE || 'https://jeevaniti.com').replace(/\/+$/, '');
const FEED = process.env.ASTROLOGER_FEED || SITE + '/apps/jeevan-niti/astrologers';
const PRODUCTS = SITE + '/products.json?limit=250';
const ASTROLOGERS_PAGE = SITE + '/pages/astrologers';
const TTL = 30 * 60 * 1000;
const FALLBACK_TTL = 5 * 60 * 1000;
const LOOKUP_BUDGET = 800;

const clean = (s, n) => (typeof s === 'string' ? s.replace(/<[^>]*>/g, ' ').replace(/[\[\]\x60]/g, '').replace(/\s+/g, ' ').trim().slice(0, n) : '');
const list = (x) => (Array.isArray(x) ? x : typeof x === 'string' ? x.split(',') : []).map((v) => clean(String(v), 60)).filter(Boolean);

// What each kind of product is traditionally used for, so recommendations match the question.
const USES = [
  [/dhan|pyrite|swastik|latkan|7 horses|owl|tortoise|kachhua|prosperity|abundance|lakshmi/i, ['money', 'wealth', 'business', 'career', 'job', 'finance', 'prosperity']],
  [/rose quartz/i, ['love', 'relationship', 'marriage', 'self-love', 'harmony']],
  [/tiger ?eye/i, ['confidence', 'career', 'courage', 'focus', 'protection', 'job']],
  [/raksha|protection/i, ['protection', 'negativity', 'evil eye', 'family', 'health']],
  [/rudraksh/i, ['peace', 'stress', 'spiritual', 'meditation', 'health', 'focus', 'study']],
  [/selenite/i, ['cleansing', 'calm', 'sleep', 'peace', 'charging crystals']],
  [/vastu|om shanti|swastik|7 horses|tortoise|owl/i, ['vastu', 'home', 'office', 'family harmony']],
  [/leo|zodiac/i, ['leo', 'zodiac', 'sun sign']],
  [/anklet/i, ['women', 'prosperity', 'grounding']],
];
const usesOf = (title, tags) => {
  const t = title + ' ' + tags.join(' ');
  return [...new Set(USES.filter(([re]) => re.test(t)).flatMap(([, u]) => u))];
};

// Fallback when the store can't be reached (kept short; live data replaces it).
const FALLBACK = {
  astrologers: [
    { name: 'Acharya Mahesh Joshi', slug: 'acharya-mahesh-joshi', specialities: ['Life Guidance', 'Career & Job', 'Business'], years: 24, languages: ['Hindi', 'English'] },
    { name: 'Manish Mishra', slug: 'manish-mishra', specialities: ['Vedic Astrology'], years: 14, languages: ['Hindi', 'English'] },
    { name: 'Anand Rai', slug: 'anand-rai', specialities: ['Numerology', 'Vedic Astrology', 'Life Guidance'], years: 12, languages: ['Hindi', 'English'] },
    { name: 'Aarav Sharma', slug: 'aarav-sharma', specialities: ['Vedic Astrology', 'Life Guidance', 'Numerology'], years: 8, languages: ['Hindi', 'English'] },
  ],
  products: [
    ['Dhan Varsha Bracelet', 'dhan-varsha-bracelet', 699], ['Raksha Bracelet', 'raksha-bracelet', 599],
    ['Raw Pyrite Bracelet', 'raw-pyrite-bracelet', 549], ['Tiger eye bracelet', 'tiger-eye', 499],
    ['Rose Quartz Chips Bracelet', 'rose-quartz-chips-bracelet', 599], ['5 Mukhi Rudraksh', '5-mukhi-rudraksh', 999],
    ['1 Mukhi Rudraksh', '1-mukhi-rudraksh', 5999], ['Pyrite Tortoise (Kachhua)', 'pyrite-tortoise-kachhua', 599],
    ['7 Horses on Raw Pyrite Frame', '7-horses-on-raw-pyrite-frame', 549], ['Raw Moroccan Selenite Plate', 'raw-moroccan-selenite-plate', 849],
    ['Raw Pyrite Anklet for Women', 'raw-pyrite-anklet-for-women', 699], ['Leo Zodiac Crystal Bracelet', 'leo-zodiac-crystal-bracelet', 399],
  ],
};

function shapeAstrologer(p) {
  const slug = clean(p.slug, 80).toLowerCase(), name = clean(p.name, 90);
  if (!/^[a-z0-9-]{2,80}$/.test(slug) || !name) return null;
  const years = Number(p.yearsExperience ?? p.years) || 0;
  const fee = Number.isInteger(p.pricePaise) && p.pricePaise > 0 ? Math.round(p.pricePaise / 100) : Number(p.fee) || 0;
  return { name, url: SITE + '/pages/astrologer-' + slug, specialities: list(p.specialities).slice(0, 8), years, languages: list(p.languages).slice(0, 5), fee, intro: clean(p.shortIntro || p.intro, 220) };
}
function shapeProduct(p) {
  const title = clean(p.title, 120), handle = clean(p.handle, 160);
  if (!title || !/^[a-z0-9-]+$/.test(handle)) return null;
  const tags = list(p.tags), price = Math.round(Number(p.variants?.[0]?.price ?? p.price) || 0);
  return { title, url: SITE + '/products/' + handle, price, uses: usesOf(title, tags) };
}

const get = async (url) => {
  const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error('Directory request failed: ' + res.status);
  return res.json();
};
function uniqueAstrologers(list) {
  const names = new Set();
  return list.filter(a => { const name = a.name.toLowerCase(); if (names.has(name)) return false; names.add(name); return true; });
}
const savedAstrologers = () => uniqueAstrologers(FALLBACK.astrologers.map(shapeAstrologer).filter(Boolean));
const savedProducts = () => FALLBACK.products.map(([title, handle, price]) => shapeProduct({ title, handle, price })).filter(Boolean);
function uniqueProducts(products) {
  const seen = new Map();
  for (const p of products) { const k = p.title.toLowerCase(); if (!seen.has(k) || seen.get(k).price > p.price) seen.set(k, p); }
  return [...seen.values()];
}
// Separate the directory from products; a slow store product feed cannot suppress recommendations.
function cachedLookup(loader, fallback) {
  let cache = null, pending = null;
  return async function lookup() {
    if (cache && Date.now() - cache.at < (cache.source === 'live' ? TTL : FALLBACK_TTL)) return cache;
    if (!pending) pending = Promise.resolve().then(loader).then(items => {
      cache = { items, source: 'live', at: Date.now() }; return cache;
    }).catch(() => {
      cache = { items: cache ? cache.items : fallback(), source: cache && cache.source !== 'snapshot' ? 'cached' : 'snapshot', at: Date.now() };
      return cache;
    }).finally(() => { pending = null; });
    if (cache) return {...cache, source: cache.source === 'live' ? 'cached' : cache.source};
    let timer;
    try { return await Promise.race([pending, new Promise(resolve => { timer = setTimeout(() => resolve({items:fallback(),source:'snapshot',at:0}), LOOKUP_BUDGET); })]); }
    finally { clearTimeout(timer); }
  };
}
const getAstrologers = cachedLookup(async () => {
  const data = await get(FEED);
  const rows = Array.isArray(data) ? data : Array.isArray(data?.profiles) ? data.profiles : Array.isArray(data?.astrologers) ? data.astrologers : null;
  if (!rows) throw new Error('Invalid astrologer directory');
  const active = rows.filter(p => p && p.active !== false && p.isActive !== false);
  const result = uniqueAstrologers(active.map(shapeAstrologer).filter(Boolean));
  if (active.length && !result.length) throw new Error('Unexpected astrologer record schema');
  return result; // a valid empty directory is not an outage
}, savedAstrologers);
const getProducts = cachedLookup(async () => {
  const data = await get(PRODUCTS);
  if (!Array.isArray(data?.products)) throw new Error('Invalid product directory');
  return uniqueProducts(data.products.filter(Boolean).map(shapeProduct).filter(Boolean));
}, savedProducts);
async function getCatalog() {
  const [a,p] = await Promise.all([getAstrologers(), getProducts()]);
  return { astrologers: a.items, products: p.items, astrologerSource: a.source, astrologersPage: ASTROLOGERS_PAGE, shop: SITE + '/collections/all', live: a.source === 'live' && p.source === 'live' };
}

const TOPICS = {
  career: ['career', 'job', 'naukri', 'promotion', 'work', 'business', 'vyapar', 'करियर', 'नौकरी', 'व्यापार'],
  money: ['money', 'paisa', 'wealth', 'finance', 'dhan', 'loan', 'debt', 'business', 'धन', 'पैसा'],
  love: ['love', 'relationship', 'pyaar', 'breakup', 'partner', 'प्यार', 'रिश्ता'],
  marriage: ['marriage', 'shaadi', 'vivah', 'matching', 'kundli milan', 'spouse', 'शादी', 'विवाह'],
  health: ['health', 'sehat', 'illness', 'stress', 'anxiety', 'sleep'],
  family: ['family', 'parivar', 'children', 'child', 'santaan', 'parents'],
  vastu: ['vastu', 'home', 'ghar', 'office', 'property'],
  numerology: ['numerology', 'number', 'name number', 'mobile number'],
  education: ['study', 'exam', 'education', 'padhai', 'student', 'शिक्षा', 'पढ़ाई'],
  spiritual: ['spiritual', 'meditation', 'puja', 'mantra', 'peace', 'shanti'],
  foreign: ['foreign', 'abroad', 'videsh', 'visa', 'settle'],
  kundli: ['kundli', 'kundali', 'birth chart', 'horoscope', 'janam'],
};
function topicWords(q) {
  const s = String(q || '').toLowerCase(), words = new Set();
  for (const [t, keys] of Object.entries(TOPICS)) if (t === s || keys.some((k) => s.includes(k))) { words.add(t); keys.forEach((k) => words.add(k)); }
  s.split(/[^a-z]+/).filter((w) => w.length > 2).forEach((w) => words.add(w));
  return [...words];
}
const score = (text, words) => words.reduce((n, w) => n + (text.includes(w) ? 1 : 0), 0);

async function recommend({ topic = '', kind = 'both', limit = 2 } = {}) {
  const c = kind === 'astrologer' ? await getAstrologers().then(a => ({astrologers:a.items,products:[],astrologerSource:a.source,astrologersPage:ASTROLOGERS_PAGE,shop:SITE+'/collections/all'})) : await getCatalog(), words = topicWords(topic), n = Math.max(1, Math.min(3, Number(limit) || 2));
  const astro = c.astrologers
    .map((a) => ({ a, s: score((a.specialities.join(' ') + ' ' + a.intro).toLowerCase(), words) * 10 + Math.min(a.years, 40) / 10 }))
    .sort((x, y) => y.s - x.s).slice(0, n).map((x) => x.a);
  const prods = c.products
    .map((p) => ({ p, s: score((p.uses.join(' ') + ' ' + p.title).toLowerCase(), words) }))
    .filter((x) => x.s > 0).sort((x, y) => y.s - x.s || x.p.price - y.p.price).slice(0, n).map((x) => x.p);
  return {
    astrologers: kind === 'product' ? [] : astro,
    products: kind === 'astrologer' ? [] : prods,
    astrologersPage: c.astrologersPage, shop: c.shop, source: c.astrologerSource,
    note: 'Use only returned names and listed specialities. Check current availability and fees on Jeevaniti before booking.',
  };
}

// Compact text for a system prompt.
async function promptBlock(withLinks = false, astrologersOnly = false) {
  const c = await getCatalog();
  const a = c.astrologers.slice(0, 60).map((x) => `- ${x.name}${x.years ? ` (${x.years} yrs)` : ''}${x.specialities.length ? ': ' + x.specialities.join(', ') : ''}${x.languages.length ? '; ' + x.languages.join('/') : ''}${withLinks ? ' — ' + x.url : ''}`).join('\n');
  const p = c.products.slice(0, 40).map((x) => `- ${x.title} (Rs ${x.price})${x.uses.length ? ': ' + x.uses.slice(0, 5).join(', ') : ''}${withLinks ? ' — ' + x.url : ''}`).join('\n');
  if (astrologersOnly) return `JEEVANITI ASTROLOGERS (bookable on ${c.astrologersPage}):\n${a}`;
  return `JEEVANITI ASTROLOGERS (bookable on ${c.astrologersPage}):\n${a}\n\nJEEVANITI PRODUCTS (on ${c.shop}):\n${p}`;
}

// Find one listed astrologer by a spoken name ("Manish ji", "Acharya Joshi"); null when nothing matches.
async function findAstrologer(name) {
  const norm = (t) => String(t || '').toLowerCase().normalize('NFKD').replace(/[^a-z\s]/g, ' ').replace(/\b(?:acharya|pandit|pt|dr|ji|shri|sri|astrologer|mr|mrs|ms)\b/g, ' ').split(/\s+/).filter(w => w.length > 1);
  const want = norm(name); if (!want.length) return null;
  const list = (await getAstrologers()).items || [];
  let best = null, bestScore = 0;
  for (const a of list) { const have = norm(a.name); const score = want.filter(w => have.includes(w)).length / want.length; if (score > bestScore) { best = a; bestScore = score; } }
  return bestScore >= 0.5 ? best : null;
}

module.exports = { getCatalog, recommend, promptBlock, findAstrologer, SITE, ASTROLOGERS_PAGE };
