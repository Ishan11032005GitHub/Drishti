'use strict';
/* Drishti's web chat flow, run on the server for message channels (WhatsApp).
   Mirrors app.js send() → handleBirthChat() / sendCore(): the decision rules are the web chat's own functions
   (web-chat-logic.js loads them from app.js); the network steps the browser makes (/api/locations, /api/chart,
   /api/transits, /api/transit-timeline, /api/consult) call the same server functions directly. */
const Birth = require('../../birth-parser');
const Intent = require('../../astrologer-intent');
const { bind } = require('./web-chat-logic');

const JEEVANITI = { productsUrl: 'https://jeevaniti.com/collections/all', servicesUrl: 'https://jeevaniti.com/pages/astrologers', astrologers: [
  { name: 'Acharya Mahesh Joshi', url: 'https://jeevaniti.com/pages/astrologer-acharya-mahesh-joshi' },
  { name: 'Acharya Dhanush Mishra', url: 'https://jeevaniti.com/pages/astrologer-dhanush-mishra' },
  { name: 'Manish Mishra', url: 'https://jeevaniti.com/pages/astrologer-manish-mishra' }] };
const UNAVAILABLE_ANSWER = 'I could not reach my reasoning engine just now, so I will not guess. Please send your question again in a minute.';
const CALCULATION_FAILED = 'I could not re-verify the requested chart or transit calculation through the ephemeris service, so I will not repeat the disputed position or timing. Please try again when calculation is available.';
const TRANSIT_LIMITATION = 'I could not retrieve the requested sidereal transit calculations from the ephemeris service, so I cannot verify the positions or timing. I will not estimate them from memory; please try again when calculation is available.';

const newConversation = () => ({ state: { language: 'english' }, session: { id: `wa-${Date.now().toString(36)}`, turns: [], voiceTurns: [], active: null }, awaitingBirth: false, pendingBirth: null, heldQuestion: '' });
const stamp = () => new Date().toISOString();

function createConversationEngine({ config, searchLocations, calculateChart, calculateTransit, calculateTransitTimeline, createSemanticConsultation, isFineDashaQuery = () => false, rootDir }) {
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  async function semanticConsultation(c, L, text, channel = 'chat', requestedTransits = null) {
    const { state, session } = c;
    const payload = { message: text, conversation: { sessionId: session.id, continuation: L.semanticHistory().some(turn => turn.role === 'assistant'), activeDomain: session.active || null, channel, userCorrection: L.isAstrologyCorrection(text) },
      language: state.language || 'english', profile: { name: state.name || '', birthDate: state.dob, birthTime: state.time, birthplace: state.place, timeZone: state.utcOffset ?? 5.5 },
      history: L.semanticHistory(), memory: session.memory?.statements?.slice(-12) || [], chart: L.semanticChartContext(),
      transit: state.lastTransit ? { targetUtc: state.lastTransit.targetUtc, conventions: state.lastTransit.conventions, ascendant: state.lastTransit.ascendant, moonSign: state.lastTransit.moonSign, placements: state.lastTransit.placements, derived: state.lastTransit.derived } : null,
      requestedTransits, jeevaniti: JEEVANITI };
    const directory = Intent.isRecommendation(text);
    if (!config.geminiApiKey && !directory && !isFineDashaQuery(payload)) return { unavailable: true, answer: UNAVAILABLE_ANSWER };
    let plan;
    try { plan = await createSemanticConsultation(config, payload); }
    catch (error) { if (error.code === 'GEMINI_BILLING_REQUIRED' || error.code === 'SEMANTIC_REASONING_NOT_CONFIGURED') return { unavailable: true, answer: UNAVAILABLE_ANSWER }; throw error; }
    if (plan?.lifeDomain && plan.lifeDomain !== 'general') session.active = plan.lifeDomain;
    return plan;
  }

  async function directoryReply(c, text) {
    try { const plan = await createSemanticConsultation(config, { message: text, language: c.state.language || 'english', conversation: { activeDomain: c.session.active || null, channel: 'chat' } }); if (plan?.answer) return plan.answer; } catch {}
    return 'The astrologer directory could not be loaded right now. You can [browse and book human astrologers](https://jeevaniti.com/pages/astrologers) directly.';
  }

  async function resolveBirthplace(birth) {
    if (birth.latitude !== undefined && birth.longitude !== undefined) return { label: birth.place, latitude: birth.latitude, longitude: birth.longitude, timeZone: '' };
    const parts0 = value => String(value).split(',').map(p => p.trim()).filter(Boolean);
    const parts = String(birth.place).split(',').map(p => p.trim()).filter(Boolean).filter(p => !/^india$/i.test(p) || parts0(birth.place).length === 1);
    const candidates = parts.length ? parts : [String(birth.place).trim()];
    let failure = null;
    for (let index = 0; index < candidates.length; index += 1) {
      const query = candidates[index], rest = candidates.slice(index + 1).join(' ').toLowerCase();
      let list;
      try { list = query.length < 2 ? [] : await searchLocations(query); } catch (error) { failure = error; continue; }
      list = [...(list || [])].sort((a, b) => (String(b.countryCode || '').toUpperCase() === 'IN') - (String(a.countryCode || '').toUpperCase() === 'IN'));
      const match = (rest && list.find(item => rest.split(/\s+/).every(word => String(item.label).toLowerCase().includes(word)))) || list[0];
      if (match) return { label: match.label, latitude: Number(match.latitude), longitude: Number(match.longitude), timeZone: match.timeZone || '', approximate: index > 0 || Boolean(match.approximate), asked: candidates[0] };
    }
    if (failure) throw failure;
    return null;
  }

  // The web birth form's submit handler.
  async function computeChart(c, say, next) {
    const L = bind(c);
    const nextProfile = next || { ...c.state };
    if (L.nativeIdentityChanged(c.state, nextProfile)) { c.state = { ...nextProfile }; c.session = { id: `wa-${Date.now().toString(36)}`, turns: [], voiceTurns: [], active: null }; }
    else Object.assign(c.state, nextProfile);
    delete c.state.lastTransit;
    if (!c.state.dob || !c.state.time || !c.state.place) return;
    try {
      const chart = await calculateChart(c.state, { rootDir });
      Object.assign(c.state, { chart, lagna: chart.ascendant.sign, sunSign: chart.placements.Sun.sign, sign: chart.moonSign });
      const count = Object.keys(chart.divisionalCharts || {}).length, s = c.state;
      say(`Your Kundli is ready${s.name ? `, ${s.name.split(' ')[0]}` : ''}. Here's the quick picture:\n\n• Rising sign (Lagna): ${chart.ascendant.sign} at ${chart.ascendant.degree}°\n• Sun: ${chart.placements.Sun.sign}\n• Moon: ${chart.moonSign}, ${chart.nakshatra.name} pada ${chart.nakshatra.pada}\n• Current Mahadasha: ${chart.mahadasha.lord} (${chart.mahadasha.start} to ${chart.mahadasha.end})\n\nAll ${count} divisional charts are ready too. Ask me anything — career, relationships, timing — or just tell me what's on your mind.`);
      if (c.heldQuestion) { const question = c.heldQuestion; c.heldQuestion = ''; await sendCore(c, question, say, true); }
    } catch (error) {
      c.state.chart = null;
      say(`I could not calculate the Kundli: ${error.message}\n\nPlease check the date and exact birth time, and send the birthplace as city and state.`);
    }
  }

  async function handleBirthChat(c, clean, parsed, say) {
    const L = bind(c), state = c.state;
    try {
      if (L.wantsKundli(clean) && !parsed.dob && !c.awaitingBirth && !parsed.time && !parsed.place && L.hasCompleteNative(state)) { await computeChart(c, say); return; }
      c.pendingBirth = Birth.merge(c.awaitingBirth ? c.pendingBirth : null, parsed);
      if (!c.pendingBirth.name && state.name && (!state.dob || !c.pendingBirth.dob || c.pendingBirth.dob === state.dob)) c.pendingBirth.name = state.name;
      c.session.birthDraft = { ...c.pendingBirth };
      if (Birth.missing(c.pendingBirth).length) { c.awaitingBirth = true; say(Birth.askMissing(c.pendingBirth)); return; }
      let location = null;
      try { location = await resolveBirthplace(c.pendingBirth); }
      catch (error) { c.awaitingBirth = true; say(`I couldn’t look up that city right now (${error.message}). Please try once more in a moment. If it keeps failing, send the place as coordinates instead, for example “21.2514, 81.6296”.`); return; }
      if (!location) { const bad = c.pendingBirth.place; c.pendingBirth.place = ''; c.session.birthDraft = { ...c.pendingBirth }; c.awaitingBirth = true; say(`I couldn’t find “${bad}”. Please send the birthplace as city, state or country — for example “Raipur, Chhattisgarh”.`); return; }
      const birth = c.pendingBirth; c.pendingBirth = null; c.awaitingBirth = false; delete c.session.birthDraft;
      { const asked = (clean.match(/(?:^|[.!?\n])\s*(?:when|what|how|will|why|which|where|who|kab|kya|kaise|kaisa|kaisi|should|can|could|would|is|are|do|does|tell|batao|bataiye)\b[^.?!\n]*\?/gi) || []).map(q => q.replace(/^[.!?\n\s]+/, '').trim()).filter(Boolean).join(' '); if (asked && !c.heldQuestion) c.heldQuestion = asked; }
      const changed = birth.dob !== state.dob || birth.time !== state.time || location.label !== state.place;
      const next = { ...state, name: birth.name || state.name || '', dob: birth.dob, time: birth.time, place: location.label, latitude: location.latitude, longitude: location.longitude, timeZone: location.timeZone || '', language: state.language || 'english' };
      if (changed) { next.lagna = ''; next.sunSign = ''; next.sign = ''; }
      next.utcOffset = L.offsetForTimeZone(next.dob, next.time, next.timeZone);
      if (location.approximate) say(`I couldn’t find “${location.asked}” on the map, so I’m using ${location.label} as the closest reference. The planets will be accurate; the rising sign can shift slightly for a very different location, so send exact coordinates (like “25.59, 85.13”) if you want it precise.`);
      say(`Got it — ${birth.dob}, ${birth.time}, ${location.label}. Calculating your Kundli now…`);
      await computeChart(c, say, next);
    } catch (error) {
      console.error('Drishti WhatsApp Kundli error', error.message);
      c.awaitingBirth = false;
      say('I could not calculate the Kundli from that message. Please check the date, time and place and send them again.');
    }
  }

  async function ensureCurrentTransit(c, L, force = false) {
    const state = c.state;
    if (!state.chart || L.requiredBirthContext().length) return null;
    const at = state.lastTransit?.targetUtc ? new Date(state.lastTransit.targetUtc).getTime() : 0;
    if (!force && at && Math.abs(Date.now() - at) < 6 * 60 * 60 * 1000) return state.lastTransit;
    try { state.lastTransit = await calculateTransit({ ...L.transitRequestBody('', ''), current: true }, { rootDir }); return state.lastTransit; }
    catch (error) { const failure = Error(`Transit verification failed: ${error.message}`); failure.code = 'ASTROLOGY_CALCULATION_FAILED'; throw failure; }
  }
  async function calculateRequestedTransits(c, L, plan) {
    if (plan?.reuse) return c.session.transitQuery;
    if (!plan?.dates?.length || !c.state.chart) return null;
    const timeline = await calculateTransitTimeline({ ...L.transitRequestBody('', ''), time: c.state.time, startDate: plan.dates[0], endDate: plan.dates[plan.dates.length - 1], focusPlanets: plan.focusPlanets, includeNakshatra: plan.includeNakshatra === true }, { rootDir });
    c.session.transitQuery = { label: plan.label, dates: plan.dates, requestedBy: plan.requestedBy, focusPlanets: timeline.focusPlanets, includeNakshatra: timeline.includeNakshatra, correction: plan.correction, sampling: timeline.sampling, convention: timeline.conventions, timeline, events: timeline.events };
    return c.session.transitQuery;
  }
  async function ensureQuestionTransits(c, L, text) {
    const plan = L.requestedTransitPlan(text), correction = L.isAstrologyCorrection(text);
    try { if (plan?.status === 'unavailable') return plan; if (plan) return await calculateRequestedTransits(c, L, plan); return await ensureCurrentTransit(c, L, correction && L.requiresTransitVerification(text)); }
    catch (error) { return { status: 'unavailable', requestedBy: text, correction, reason: `Verified ephemeris calculation failed: ${error.message}` }; }
  }
  async function recalculateChartForVerification(c, L, text) {
    const correction = L.isAstrologyCorrection(text), chartClaim = /\b(?:natal|birth chart|kundli|lagna|ascendant|rashi|moon sign|sun sign|house|lordship|aspect|yoga|dasha|placement|position|sign|degree|sun|moon|mercury|venus|mars|jupiter|saturn|rahu|ketu)\b/i.test(text);
    if (!correction || !chartClaim || !c.state.chart) return null;
    if (L.requiredBirthContext().length) { const failure = Error('The natal chart cannot be re-verified without the saved birth details.'); failure.code = 'ASTROLOGY_CALCULATION_FAILED'; throw failure; }
    try { const chart = await calculateChart(c.state, { rootDir }); Object.assign(c.state, { chart, lagna: chart.ascendant.sign, sunSign: chart.placements.Sun.sign, sign: chart.moonSign }); return chart; }
    catch (error) { const failure = Error(`Natal chart verification failed: ${error.message}`); failure.code = 'ASTROLOGY_CALCULATION_FAILED'; throw failure; }
  }

  async function sendCore(c, clean, say, replaying = false) {
    if (!replaying) c.session.turns.push({ role: 'user', text: clean, at: stamp() });
    let L = bind(c);
    if (L.wantsKundli(clean)) { const missing = L.requiredBirthContext(); if (missing.length) say('Please provide:\n' + missing.map(item => '• ' + item).join('\n')); else await computeChart(c, say); return; }
    try {
      await recalculateChartForVerification(c, L, clean);
      L = bind(c);
      const requested = c.state.chart ? await ensureQuestionTransits(c, L, clean) : null;
      if (requested?.status === 'unavailable' && (L.requiresTransitVerification(clean) || requested.correction)) { say(TRANSIT_LIMITATION); return; }
      const plan = await semanticConsultation(c, L, clean, 'chat', requested).catch(() => sleep(1200).then(() => semanticConsultation(c, bind(c), clean, 'chat', requested)));
      say(plan?.answer || UNAVAILABLE_ANSWER);
    } catch (error) {
      console.error('Drishti WhatsApp semantic response error', error.message);
      say(error.code === 'ASTROLOGY_CALCULATION_FAILED' ? CALCULATION_FAILED : UNAVAILABLE_ANSWER);
    }
  }

  /* One incoming message → the replies the web chat would show, in order. Mutates c. */
  async function respond(c, text) {
    const out = [], say = t => { c.session.turns.push({ role: 'guide', text: t, at: stamp() }); out.push(t); };
    if (!text || !text.trim()) return out;
    const clean = text.trim();
    if (Intent.isRecommendation(clean)) { c.session.turns.push({ role: 'user', text: clean, at: stamp() }); say(await directoryReply(c, clean)); return out; }
    const L = bind(c);
    const parsed = Birth.parse(clean, { awaiting: c.awaitingBirth, expect: c.awaitingBirth ? Birth.expecting(c.pendingBirth) : '' });
    if (L.birthChatIntent(clean, parsed)) { c.session.turns.push({ role: 'user', text: clean, at: stamp() }); await handleBirthChat(c, clean, parsed, say); return out; }
    if (!c.state.chart && !L.hasCompleteNative(c.state) && L.isPersonalQuestion(clean)) {
      c.session.turns.push({ role: 'user', text: clean, at: stamp() });
      c.heldQuestion = clean;
      const plan = await semanticConsultation(c, L, clean).catch(() => null);
      say(plan && !plan.unavailable && plan.answer ? plan.answer : L.ASK_BIRTH);
      return out;
    }
    await sendCore(c, clean, say);
    c.session.turns = c.session.turns.slice(-60);
    return out;
  }

  return { respond, newConversation };
}

module.exports = { createConversationEngine, newConversation };
