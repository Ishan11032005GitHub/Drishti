'use strict';
/* Daily social post: today's sky from Drishti's own ephemeris (sidereal, Lahiri), written up for each platform.
   Facts are calculated; Gemini only writes the words around them and may not add positions or predictions. */
const PLANETS = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Rahu', 'Ketu'];
const short = sign => String(sign || '').replace(/\s*\(.*$/, '');
const english = sign => (/\(([^)]+)\)/.exec(String(sign || '')) || [])[1] || short(sign);

async function skyFacts(day, { calculateTransit, rootDir }) {
  const at = (d, time) => calculateTransit({ astrologyMode: 'vedic', date: d, time, latitude: 28.6139, longitude: 77.209, utcOffset: 5.5, place: 'New Delhi' }, { rootDir });
  const next = new Date(Date.parse(`${day}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  const [am, nextAm] = await Promise.all([at(day, '06:00'), at(next, '06:00')]);
  const changes = PLANETS.filter(p => p !== 'Moon' && am.placements[p].signIndex !== nextAm.placements[p].signIndex)
    .map(p => `${p} moves from ${short(am.placements[p].sign)} into ${short(nextAm.placements[p].sign)} (${english(nextAm.placements[p].sign)})`);
  return {
    day,
    moon: { sign: am.moonSign, nakshatra: am.nakshatra.name, pada: am.nakshatra.pada, nextSign: nextAm.moonSign !== am.moonSign ? nextAm.moonSign : null },
    sun: am.placements.Sun.sign,
    retrograde: PLANETS.filter(p => !['Rahu', 'Ketu', 'Sun', 'Moon'].includes(p) && am.placements[p].longitudeSpeed < 0),
    positions: PLANETS.map(p => ({ planet: p, sign: am.placements[p].sign, degree: am.placements[p].degree })),
    changes,
    source: 'Drishti ephemeris, sidereal (Lahiri), New Delhi, 06:00 IST',
  };
}

const SYSTEM = `You write the daily social media post for Jeevan Niti (jeevaniti.com), an Indian Vedic astrology brand with an AI astrologer called Drishti and verified human astrologers.
Use ONLY the calculated facts given (Moon sign, nakshatra, Sun sign, retrograde planets, sign changes). Never add other positions, degrees or events.
Tone: warm, calm, uplifting, simple English with an occasional Hindi word (Namaste, shubh, gochar). No fear, no guaranteed outcomes, no health, money or legal promises. General guidance for everyone, not personal predictions.
Return JSON only.`;
const SCHEMA = { type: 'object', properties: {
  headline: { type: 'string', description: 'max 7 words, for the image' },
  insight: { type: 'string', description: 'one sentence for the image, max 22 words' },
  instagram: { type: 'string', description: '60-120 words + a line of 8-12 hashtags; end with: Ask Drishti free at jeevaniti.com (link in bio)' },
  x: { type: 'string', description: 'max 240 characters including https://jeevaniti.com/pages/drishti and 1-2 hashtags' },
  linkedin: { type: 'string', description: '50-90 words, reflective, ends with https://jeevaniti.com/pages/drishti, max 3 hashtags' },
  youtubeTitle: { type: 'string', description: 'max 90 characters, ends with #Shorts' },
  youtubeDescription: { type: 'string', description: '40-80 words, include https://jeevaniti.com/pages/drishti and 3-5 hashtags' },
}, required: ['headline', 'insight', 'instagram', 'x', 'linkedin', 'youtubeTitle', 'youtubeDescription'] };

function fallbackCopy(f) {
  const moon = `${short(f.moon.sign)} (${english(f.moon.sign)})`, retro = f.retrograde.length ? ` ${f.retrograde.join(' and ')} ${f.retrograde.length > 1 ? 'are' : 'is'} retrograde.` : '';
  const change = f.changes[0] ? ` ${f.changes[0]}.` : '';
  const line = `Moon in ${moon}, ${f.moon.nakshatra} nakshatra.${change}${retro}`;
  return {
    headline: `Moon in ${short(f.moon.sign)} today`,
    insight: `${f.moon.nakshatra} nakshatra: a good day to move steadily and with intention.`,
    instagram: `Namaste 🙏 Today's gochar: ${line}\n\nTake a quiet moment this morning to set one clear intention for the day.\n\nAsk Drishti free at jeevaniti.com (link in bio)\n\n#VedicAstrology #Jyotish #DailyAstrology #Nakshatra #${f.moon.nakshatra.replace(/\W/g, '')} #MoonSign #Astrology #JeevanNiti`,
    x: `Today's gochar: ${line} https://jeevaniti.com/pages/drishti #VedicAstrology`.slice(0, 280),
    linkedin: `Today's sky, in brief: ${line}\n\nA reminder that steady, intentional work compounds.\n\nhttps://jeevaniti.com/pages/drishti #VedicAstrology #Jyotish`,
    youtubeTitle: `Today's Gochar: Moon in ${english(f.moon.sign)}, ${f.moon.nakshatra} #Shorts`.slice(0, 100),
    youtubeDescription: `Today's Vedic sky: ${line}\nAsk Drishti, our AI astrologer, free: https://jeevaniti.com/pages/drishti\n#VedicAstrology #Jyotish #Shorts`,
  };
}

async function writeCopy(facts, { config, fetchImpl = globalThis.fetch }) {
  if (!config.geminiApiKey) return { ...fallbackCopy(facts), writer: 'template' };
  try {
    const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${config.geminiModel}:generateContent`, { method: 'POST', signal: AbortSignal.timeout(45000), headers: { 'x-goog-api-key': config.geminiApiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: 'user', parts: [{ text: `Calculated facts for ${facts.day}:\n${JSON.stringify({ moon: facts.moon, sun: facts.sun, retrograde: facts.retrograde, changes: facts.changes })}` }] }], generationConfig: { temperature: 0.7, responseMimeType: 'application/json', responseJsonSchema: SCHEMA } }) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error?.message || `Gemini ${res.status}`);
    const out = JSON.parse((body.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join(''));
    for (const k of SCHEMA.required) if (typeof out[k] !== 'string' || !out[k].trim()) throw new Error(`missing ${k}`);
    out.x = out.x.slice(0, 280); out.youtubeTitle = out.youtubeTitle.slice(0, 100); out.headline = out.headline.slice(0, 60); out.insight = out.insight.slice(0, 180);
    return { ...out, writer: 'gemini' };
  } catch (error) {
    console.warn('[social] copy fallback:', error.message);
    return { ...fallbackCopy(facts), writer: 'template' };
  }
}

module.exports = { skyFacts, writeCopy, fallbackCopy, short, english };
