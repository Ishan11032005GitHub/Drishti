'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { mintLiveToken, VOICES } = require('../src/ai/live-token.js');
const lv = fs.readFileSync(path.join(__dirname, '..', 'live-voice.js'), 'utf8');
const vc = fs.readFileSync(path.join(__dirname, '..', 'video-call.js'), 'utf8');

test('voice prompt: Vedic opens in Hinglish with an Indian accent, Western in American English', () => {
  assert.match(lv, /vedic\s*\?\s*"- OPENING: open the call in natural Hinglish[^"]*Indian accent/);
  assert.match(lv, /: "- OPENING: open the call in English with a natural General American accent/);
  assert.match(lv, /cfg\.mode === "western" \? "American-accented English" : "Indian-accented Hinglish"/);
});

test('voice prompt: tone, language and wording adapt to the caller without changing substance', () => {
  assert.match(lv, /ADAPT TO THE CALLER every turn/);
  assert.match(lv, /the facts, advice and substance never change/);
});

test('Acharya Dev uses the gravelly Algenib voice with a deep husky delivery instruction; Gauri is unchanged', () => {
  assert.match(vc, /id: "dev", name: "Acharya Dev", voice: "Algenib"/);
  assert.match(vc, /id: "gauri", name: "Gauri", voice: "Gacrux"/);
  assert.match(lv, /as && as\.id === "dev" \? "- YOUR VOICE: deep, low-pitched and husky/);
  assert.equal(VOICES.Algenib, 'male');
});

test('token minting accepts Algenib and locks it into the session', async () => {
  const realFetch = global.fetch; let body;
  global.fetch = async (url, opt) => { body = JSON.parse(opt.body); return { ok: true, json: async () => ({ name: 'tok' }) }; };
  try {
    const r = await mintLiveToken('k', 'ip-algenib', 'Algenib');
    assert.equal(r.status, 200); assert.equal(r.body.voice, 'Algenib');
    assert.equal(body.bidiGenerateContentSetup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Algenib');
  } finally { global.fetch = realFetch; }
});

test('gendered Hindi future forms: Dev masculine, Gauri feminine', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'live-voice.js'), 'utf8');
  assert.match(src, /main karunga/);
  assert.match(src, /main karungi/);
  assert.match(src, /Never use the masculine \\"karunga\\"/);
  assert.match(src, /Never use the feminine \\"karungi\\"/);
});
