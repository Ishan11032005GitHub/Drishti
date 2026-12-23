'use strict';
/* Voice note → text with the same Gemini key Drishti already uses. The text then goes through the normal chat flow. */
const PROMPT = 'Transcribe this voice note exactly as spoken. Keep the speaker\'s own words and language; write Hindi or Hinglish speech in Roman script (Hinglish), not Devanagari. Write dates, times and numbers as digits. Output only the transcript, with no quotes, labels or commentary. If there is no clear speech, output nothing.';

async function transcribe(config, audio, mimeType, fetchImpl = globalThis.fetch) {
  if (!config.geminiApiKey) throw Object.assign(new Error('Voice notes need GEMINI_API_KEY.'), { code: 'SEMANTIC_REASONING_NOT_CONFIGURED' });
  const models = [config.geminiModel, ...String(config.geminiFallbackModels || '').split(',')].map(m => String(m || '').trim()).filter(Boolean);
  let last;
  for (const model of [...new Set(models)]) {
    try {
      const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', signal: AbortSignal.timeout(45000),
        headers: { 'x-goog-api-key': config.geminiApiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: PROMPT }, { inline_data: { mime_type: String(mimeType || 'audio/ogg').split(';')[0], data: audio.toString('base64') } }] }], generationConfig: { temperature: 0, maxOutputTokens: 2048 } }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error?.message || `Gemini returned ${res.status}`);
      return (body.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim().replace(/^["“]|["”]$/g, '');
    } catch (error) { last = error; }
  }
  throw last || new Error('Transcription failed');
}

module.exports = { transcribe };
