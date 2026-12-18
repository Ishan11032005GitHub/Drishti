'use strict';
// Mints single-use Gemini Live ephemeral tokens (same approach as the VOX voice agent).
// The permanent API key never leaves the server.
const MODEL = process.env.GEMINI_LIVE_MODEL || 'gemini-4-live';
const VOICE = 'Gacrux'; // default voice: calm, mature female (devotional, not breathy)
// Same 8 Gemini voices as VOX. The chosen one is locked into the token (as VOX does), so the call can't drift to another voice.
const VOICES = { Charon: 'male', Algieba: 'male', Puck: 'male', Fenrir: 'male', Sulafat: 'female', Aoede: 'female', Kore: 'female', Leda: 'female', Gacrux: 'female' };
const hits = new Map();
function limited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 12;
}
async function mintLiveToken(apiKey, ip, requestedVoice) {
  const voice = Object.prototype.hasOwnProperty.call(VOICES, requestedVoice) ? requestedVoice : VOICE;
  if (!apiKey) return { status: 503, body: { error: 'Voice needs GEMINI_API_KEY on the server.' } };
  if (limited(ip || 'x')) return { status: 429, body: { error: 'Too many voice sessions. Please wait a moment.' } };
  const now = Date.now();
  try {
    const upstream = await fetch('https://generativelanguage.googleapis.com/v1beta/auth_tokens', {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uses: 1,
        expireTime: new Date(now + 30 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(now + 60 * 1000).toISOString(),
        // With bidiGenerateContentSetup present, omitting fieldMask locks ALL
        // setup fields, including unset systemInstruction and tools. Lock only
        // the model and audio/voice generation configuration so the browser's
        // per-consultation chart context, astrology tools and transcription
        // settings are actually applied by Gemini Live.
        fieldMask: 'model,generationConfig',
        bidiGenerateContentSetup: { model: `models/${MODEL}`, generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } } }
      }),
      signal: AbortSignal.timeout(15000)
    });
    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok || typeof payload.name !== 'string') {
      return { status: 502, body: { error: payload?.error?.message || 'Could not create a voice session.' } };
    }
    return { status: 200, body: { token: payload.name, model: `models/${MODEL}`, voice, gender: VOICES[voice] } };
  } catch {
    return { status: 502, body: { error: 'Voice service is unavailable. Try again.' } };
  }
}
module.exports = { mintLiveToken, MODEL, VOICE, VOICES };
