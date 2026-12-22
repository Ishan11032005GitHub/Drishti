'use strict';
// Mints single-use Gemini Live ephemeral tokens (same approach as the VOX voice agent).
// The permanent API key never leaves the server.
const MODEL = process.env.GEMINI_LIVE_MODEL || 'gemini-4-live';
const VOICE = 'Gacrux'; // default voice: calm, mature female (devotional, not breathy)
// Gemini voices (Algenib is the gravelly male voice used for Acharya Dev). Same set as VOX plus Algenib. The chosen one is locked into the token (as VOX does), so the call can't drift to another voice.
const VOICES = { Algenib: 'male', Charon: 'male', Algieba: 'male', Puck: 'male', Fenrir: 'male', Sulafat: 'female', Aoede: 'female', Kore: 'female', Leda: 'female', Gacrux: 'female' };
const hits = new Map();
const LIVE_TOOL_NAMES = new Set(['get_birth_context','save_spoken_birth_details','get_natal_chart','analyze_event','get_jyotish_sources','get_transits','get_transit_timeline','get_dasha','show_astrologers','connect_astrologer','set_reply_language']);
// Copy just the per-call context and our known function declarations. Never
// accept a client-selected model, permanent key, generation settings, or other
// provider services. The token is constrained to the complete validated setup.
function sessionSetup(client) {
  if (client == null) return null; // legacy clients use the explicit field mask
  if (typeof client !== 'object' || Array.isArray(client)) throw new Error('Invalid voice session context.');
  const text = client.systemInstruction?.parts;
  if (!Array.isArray(text) || text.length !== 1 || typeof text[0]?.text !== 'string' || !text[0].text.trim() || text[0].text.length > 48000)
    throw new Error('Voice context is missing or too large.');
  const groups = client.tools;
  if (!Array.isArray(groups) || groups.length !== 1 || !Array.isArray(groups[0]?.functionDeclarations))
    throw new Error('Invalid voice tool declarations.');
  const declarations = groups[0].functionDeclarations;
  const names = new Set();
  if (declarations.length > LIVE_TOOL_NAMES.size || JSON.stringify(declarations).length > 24000)
    throw new Error('Voice tool declarations are too large.');
  for (const f of declarations) {
    if (!f || !LIVE_TOOL_NAMES.has(f.name) || names.has(f.name) || typeof f.description !== 'string' || !f.parameters || typeof f.parameters !== 'object')
      throw new Error('Unsupported voice tool declaration.');
    names.add(f.name);
  }
  const setup = {
    systemInstruction: {parts:[{text:text[0].text}]},
    tools: [{functionDeclarations:declarations.map(f=>({name:f.name,description:f.description,behavior:'BLOCKING',parameters:f.parameters}))}],
    inputAudioTranscription: {},
    outputAudioTranscription: {}
  };
  // Match the supported app VAD configuration; no arbitrary provider options.
  if (client.realtimeInputConfig) setup.realtimeInputConfig = {
    automaticActivityDetection: {startOfSpeechSensitivity:'START_SENSITIVITY_HIGH',endOfSpeechSensitivity:'END_SENSITIVITY_LOW',prefixPaddingMs:360,silenceDurationMs:650},
    activityHandling:'START_OF_ACTIVITY_INTERRUPTS'
  };
  return setup;
}
function limited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 12;
}
async function mintLiveToken(apiKey, ip, requestedVoice, clientSetup) {
  const voice = Object.prototype.hasOwnProperty.call(VOICES, requestedVoice) ? requestedVoice : VOICE;
  if (!apiKey) return { status: 503, body: { error: 'Voice needs GEMINI_API_KEY on the server.' } };
  if (limited(ip || 'x')) return { status: 429, body: { error: 'Too many voice sessions. Please wait a moment.' } };
  let context;
  try { context = sessionSetup(clientSetup); }
  catch (error) { return {status: 422, body:{error:error.message}}; }
  const now = Date.now();
  try {
    const upstream = await fetch('https://generativelanguage.googleapis.com/v1beta/auth_tokens', {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uses: 1,
        expireTime: new Date(now + 30 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(now + 60 * 1000).toISOString(),
        // A constrained token with no fieldMask completely replaces the
        // browser setup. Bind all required per-consultation fields in that
        // case. Older clients use an explicit partial mask instead.
        ...(context ? {} : {fieldMask:'model,generationConfig'}),
        bidiGenerateContentSetup: { model: `models/${MODEL}`, generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } }, ...(context || {}) }
      }),
      signal: AbortSignal.timeout(15000)
    });
    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok || typeof payload.name !== 'string') {
      return { status: 502, body: { error: payload?.error?.message || 'Could not create a voice session.' } };
    }
    return { status: 200, body: { token: payload.name, model: `models/${MODEL}`, voice, gender: VOICES[voice], setupPolicy: context ? "token-bound-context-v1" : "model-voice-fields-v1" } };
  } catch {
    return { status: 502, body: { error: 'Voice service is unavailable. Try again.' } };
  }
}
module.exports = { mintLiveToken, sessionSetup, MODEL, VOICE, VOICES };

