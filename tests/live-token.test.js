const test = require('node:test');
const assert = require('node:assert/strict');
const { mintLiveToken, MODEL, VOICE } = require('../src/ai/live-token');

test('ephemeral token pins model and voice without discarding live consultation system instructions, tools or transcripts',async t=>{
  let payload;
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.match(url,/v1beta\/auth_tokens$/);
    assert.equal(options.headers['x-goog-api-key'],'fixture-key');
    payload=JSON.parse(options.body);
    return {ok:true,json:async()=>({name:'ephemeral-fixture-token'})};
  });
  const result=await mintLiveToken('fixture-key','fixture-live-token-test','Charon');
  assert.equal(result.status,200);
  assert.equal(result.body.token,'ephemeral-fixture-token');
  assert.equal(result.body.model,`models/${MODEL}`);
  assert.equal(result.body.voice,'Charon');
  assert.equal(payload.uses,1);
  assert.equal(payload.bidiGenerateContentSetup.model,`models/${MODEL}`);
  assert.deepEqual(payload.bidiGenerateContentSetup.generationConfig.responseModalities,['AUDIO']);
  assert.equal(payload.bidiGenerateContentSetup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName,'Charon');
  // A missing or empty mask with a constrained setup silently replaces the
  // browser's entire live setup. Keep a nonempty explicit allowlist of locks.
  assert.deepEqual(payload.fieldMask.split(','),['model','generationConfig']);
  for(const key of ['systemInstruction','tools','realtimeInputConfig','inputAudioTranscription','outputAudioTranscription'])
    assert.equal(payload.bidiGenerateContentSetup[key],undefined);
  assert.ok(Date.parse(payload.newSessionExpireTime)-Date.now()<=60000);
  assert.ok(Date.parse(payload.expireTime)-Date.now()<=1800000);
  assert.equal(JSON.stringify(result.body).includes('fixture-key'),false);
});

test('unrecognized voice remains locked to the approved default and missing API key fails closed',async t=>{
  let body;
  t.mock.method(globalThis,'fetch',async(_url,options)=>{body=JSON.parse(options.body);return{ok:true,json:async()=>({name:'fixture'})}});
  const result=await mintLiveToken('fixture-key','fixture-live-token-default','unknown-voice');
  assert.equal(result.body.voice,VOICE);
  assert.equal(body.bidiGenerateContentSetup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName,VOICE);
  const denied=await mintLiveToken('','fixture-live-token-default','Charon');
  assert.equal(denied.status,503);
  assert.equal(denied.body.token,undefined);
});
