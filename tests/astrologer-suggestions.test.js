const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path');
process.env.JEEVANITI_SITE='https://jeevaniti.invalid';
const eng=require('../src/ai/consultation-engine');
const plan=(answer,lifeDomain,extra={})=>({answer,lifeDomain,needsClarification:false,...extra});
test('text chat: answer unchanged, matching Jeevan Niti astrologers added under it',async()=>{
  const ans='Your 7th house lord Jupiter is strong; marriage looks likely in 2027-28.';
  const p=await eng._withAstrologerSuggestions(plan(ans,'marriage'),{message:'Meri shaadi kab hogi?'});
  assert.ok(p.answer.startsWith(ans));
  assert.match(p.answer,/Is vishay ke liye suggested Jeevan Niti astrologer:\*\* \[[^\]]+\]\(https:\/\/jeevaniti\.invalid\/pages\/astrologer-[a-z0-9-]+\)/);
  const c=await eng._withAstrologerSuggestions(plan('Career answer.','career'),{message:'Should I change my job?'});
  assert.match(c.answer,/Suggested Jeevan Niti astrologers for this:\*\* \[Acharya Mahesh Joshi\]/);
});
test('clarifying questions still offer a human astrologer; no duplicates',async()=>{
  const q=await eng._withAstrologerSuggestions(plan('Please share your birth time.','general',{needsClarification:true}),{message:'I want to know about my career'});
  assert.match(q.answer,/^Please share your birth time\.\n\n\*\*Suggested Jeevan Niti astrologers for this:/);
  const once=await eng._withAstrologerSuggestions(plan('x','career'),{message:'job'});
  const twice=await eng._withAstrologerSuggestions({...once},{message:'job'});
  assert.equal(once.answer,twice.answer);
});
test('voice: tool + short rule, no astrologer list in the prompt',()=>{
  const lv=fs.readFileSync(path.join(__dirname,'..','live-voice.js'),'utf8');
  assert.match(lv,/name: "show_astrologers"/);assert.match(lv,/never claim to be the only astrologer/);
  assert.doesNotMatch(lv,/ASTROLOGER LIST/);
});

test('explicit recommendations bypass Gemini, chart and birth intake',async()=>{
  const p=await eng.createSemanticConsultation({geminiApiKey:''},{message:'Recommend a human astrologer for my career',language:'english'});
  assert.equal(p.needsClarification,false);
  assert.match(p.answer,/Acharya Mahesh Joshi/);
  assert.match(p.answer,/https:\/\/jeevaniti\.invalid\/pages\/astrologer-/);
  assert.match(p.answer,/saved directory entries/);
});

test('direct requests get an explicit named human recommendation',async()=>{
  const p=await eng._withAstrologerSuggestions(plan('Yes, Jeevan Niti has human astrologers.','general'),{message:'Recommend a human astrologer'});
  assert.match(p.answer,/\*\*My human-astrologer recommendation:\*\* \[[^\]]+\]\(https:\/\/jeevaniti\.invalid\/pages\/astrologer-/);
});
test('no booking cards under a plain greeting',async()=>{
  const g=await eng._withAstrologerSuggestions(plan('Namaste! Good to meet you.','general'),{message:'Hi'});
  assert.equal(g.answer,'Namaste! Good to meet you.');
});
test('greetings get no cards even when the model asks a clarifying question',async()=>{
  for(const m of ['Hi','hello there','Namaste ji','Thank you!','good morning']){const g=await eng._withAstrologerSuggestions(plan('Namaste! What is on your mind?','general',{needsClarification:true}),{message:m});assert.equal(g.answer,'Namaste! What is on your mind?',m)}
});
