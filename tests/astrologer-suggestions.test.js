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
test('no suggestion on clarifying questions; no duplicates',async()=>{
  const q=await eng._withAstrologerSuggestions(plan('Please share your birth time.','general',{needsClarification:true}),{message:'hi'});
  assert.equal(q.answer,'Please share your birth time.');
  const once=await eng._withAstrologerSuggestions(plan('x','career'),{message:'job'});
  const twice=await eng._withAstrologerSuggestions({...once},{message:'job'});
  assert.equal(once.answer,twice.answer);
});
test('voice: tool + short rule, no astrologer list in the prompt',()=>{
  const lv=fs.readFileSync(path.join(__dirname,'..','live-voice.js'),'utf8');
  assert.match(lv,/name: "show_astrologers"/);assert.match(lv,/never claim to be the only astrologer/);
  assert.doesNotMatch(lv,/ASTROLOGER LIST/);
});
