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

test('token binds exact active chart context and known tools instead of dropping client-only fields',async t=>{
  let payload;
  t.mock.method(globalThis,'fetch',async(_url,options)=>{payload=JSON.parse(options.body);return{ok:true,json:async()=>({name:'bound-token'})}});
  const context={systemInstruction:{parts:[{text:'Synthetic native: Jupiter Mahadasha, Mars Antardasha.'}]},tools:[{functionDeclarations:[{name:'get_dasha',description:'Return current calculated dasha.',behavior:'BLOCKING',parameters:{type:'OBJECT',properties:{}}}]}],realtimeInputConfig:{automaticActivityDetection:{startOfSpeechSensitivity:'START_SENSITIVITY_HIGH'}},model:'untrusted-model',generationConfig:{responseModalities:['TEXT']}};
  const result=await mintLiveToken('fixture','context-test','Charon',context);
  assert.equal(result.status,200);
  assert.equal(result.body.setupPolicy,'token-bound-context-v1');
  assert.equal(payload.fieldMask,undefined);
  const setup=payload.bidiGenerateContentSetup;
  assert.equal(setup.systemInstruction.parts[0].text,context.systemInstruction.parts[0].text);
  assert.equal(setup.tools[0].functionDeclarations[0].name,'get_dasha');
  assert.equal(setup.tools[0].functionDeclarations[0].behavior,'BLOCKING');
  assert.deepEqual(setup.inputAudioTranscription,{});
  assert.deepEqual(setup.outputAudioTranscription,{});
  assert.equal(setup.realtimeInputConfig.activityHandling,'START_OF_ACTIVITY_INTERRUPTS');
  assert.equal(setup.model,`models/${MODEL}`);
  assert.deepEqual(setup.generationConfig.responseModalities,['AUDIO']);
  assert.equal(setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName,'Charon');
  assert.doesNotMatch(JSON.stringify(result.body),/Synthetic native|fixture/);
});

test('token refuses arbitrary tools and missing session prompt before sending anything upstream',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>{throw new Error('must not contact upstream')});
  const invalid={systemInstruction:{parts:[{text:'test'}]},tools:[{functionDeclarations:[{name:'invalid',description:'unknown',parameters:{type:'OBJECT'}}]}]};
  assert.equal((await mintLiveToken('fixture','invalid-context-test','Gacrux',invalid)).status,422);
  assert.equal((await mintLiveToken('fixture','invalid-context-test','Gacrux',{tools:[]})).status,422);
  assert.equal(fetch.mock.callCount(),0);
});


test('spoken birth capture tool is accepted without changing selected voice or audio modality',async t=>{
 let body;
 t.mock.method(globalThis,'fetch',async(_url,opts)=>{body=JSON.parse(opts.body);return {ok:true,json:async()=>({name:'spoken-token'})}});
 const setup={systemInstruction:{parts:[{text:'Capture and confirm spoken details.'}]},tools:[{functionDeclarations:[{name:'save_spoken_birth_details',description:'Stage and confirm the birth details',parameters:{type:'OBJECT',properties:{action:{type:'STRING'}}}}]}]};
 const r=await mintLiveToken('fixture','spoken-token-test','Charon',setup);
 assert.equal(r.status,200);
 assert.equal(body.bidiGenerateContentSetup.tools[0].functionDeclarations[0].name,'save_spoken_birth_details');
 assert.equal(body.bidiGenerateContentSetup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName,'Charon');
 assert.deepEqual(body.bidiGenerateContentSetup.generationConfig.responseModalities,['AUDIO']);
});
