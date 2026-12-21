const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path');
process.env.JEEVANITI_SITE='https://jeevaniti.invalid';
const eng=require('../src/ai/consultation-engine');
const plan=(answer,lifeDomain,extra={})=>({answer,lifeDomain,needsClarification:false,...extra});
const chart={ascendant:{sign:'Leo'},placements:{Sun:{sign:'Taurus'}}};
const convo=(pairs)=>pairs.flatMap(([u,a])=>[{role:'user',content:u},{role:'assistant',content:a}]);
const talk=convo([['I lost my job last month','I am sorry, that is heavy.'],['Rohit, 5 June 1990, 10:30 am, Lucknow','Your Kundli is ready, Rohit.'],['When will I get a new job?','Your Saturn period supports steady work.'],['I have a bank interview next week','That is promising; prepare well.'],['My wife is worried about money','It makes sense she worries.'],['Should we delay buying a house?','Waiting a few months is wiser.']]);
test('no astrologer suggestions before a real conversation',async()=>{
  for(const [msg,pl,hist,ch] of [['I lost my job and I am stressed',plan('I am sorry.','career'),[],null],['When will I get a job?',plan('Your 10th house…','career'),convo([['hi','Hello!']]),chart],['Hi',plan('Hello!','general'),talk,chart]]){
    const r=await eng._withAstrologerSuggestions(pl,{message:msg,history:hist,chart:ch});assert.equal(r.answer,pl.answer,msg);
  }
});
test('after a real conversation: one natural line, chosen from everything they talked about',async()=>{
  const r=await eng._withAstrologerSuggestions(plan('Stay steady this month.','career'),{message:'Any remedy?',history:talk,chart});
  assert.match(r.answer,/^Stay steady this month\.\n\nYour chart already gives a clear picture of [^.]+\. The natural next step is a one-on-one session with a Jeevan Niti astrologer: .*fine-tune your birth time.*personal remedies.*addressed fully and personally there: \[[^\]]+\]\(https:\/\/jeevaniti\.invalid\/pages\/astrologer-/);
  assert.doesNotMatch(r.answer,/\b(?:cannot|can't|unable|limited|limitation|only an AI)\b/i);
  assert.match(r.answer,/your career|money|home and property/);
  const again=await eng._withAstrologerSuggestions(plan('Keep going.','career'),{message:'Ok what else?',history:[...talk,{role:'user',content:'Any remedy?'},{role:'assistant',content:r.answer}],chart});
  assert.equal(again.answer,'Keep going.');
});
test('asking for an astrologer gets one straight away; no duplicates',async()=>{
  const r=await eng._withAstrologerSuggestions(plan('Yes, we have human astrologers.','general'),{message:'Can you recommend a human astrologer?',history:[],chart:null});
  assert.match(r.answer,/My human-astrologer recommendation:\*\* \[/);
  const twice=await eng._withAstrologerSuggestions({...r},{message:'Can you recommend a human astrologer?'});
  assert.equal(r.answer,twice.answer);
});
test('a new issue later in a long chat brings a fresh, matching suggestion',async()=>{
  const first=await eng._withAstrologerSuggestions(plan('Stay steady.','career'),{message:'Any remedy?',history:talk,chart});
  const later=[...talk,{role:'user',content:'Any remedy?'},{role:'assistant',content:first.answer},{role:'user',content:'thanks'},{role:'assistant',content:'Welcome!'},{role:'user',content:'ok'},{role:'assistant',content:'Sure.'}];
  const r=await eng._withAstrologerSuggestions(plan('Studies look supportive.','education'),{message:'My son has board exams in March, how will he do?',history:later,chart});
  assert.match(r.answer,/clear picture of (?:your studies|your family)/);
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
test('feelings are not topics: stress about a job reads as career, not health',async()=>{
  const t=[['Hi','Hello!'],["I'm stressed. I lost my job last month.",'I am sorry.'],['Rohit, 5 June 1990, 10:30 am, Lucknow','Your Kundli is ready.'],['When will I get a new job? Bank interview next week.','Good step.'],['Thanks','Welcome.']].flatMap(([u,a])=>[{role:'user',content:u},{role:'assistant',content:a}]);
  const r=await eng._withAstrologerSuggestions(plan('Wait a few months.','finance'),{message:'My wife is worried about money. Should we delay buying a house?',history:t,chart:{ascendant:{sign:'Leo'}}});
  assert.match(r.answer,/clear picture of your career and money/);
});

test('at the right moment the model is asked to recommend a session itself, with reasons and confidence; cards follow its words',async()=>{
  const chartC={ascendant:{sign:'Leo'}};
  const t=[['I lost my job','Sorry.'],['Rohit, 5 June 1990, Lucknow','Your Kundli is ready.'],['New job when?','Soon.'],['Bank interview','Prepare.'],['Thanks','Welcome.']].flatMap(([u,a])=>[{role:'user',content:u},{role:'assistant',content:a}]);
  const seen=[];global.fetch=async(url,o)=>{if(!String(url).includes('generativelanguage'))return new Response('{}',{status:404});const body=JSON.parse(o.body);seen.push(body);
    return new Response(JSON.stringify({candidates:[{content:{parts:[{text:JSON.stringify({answer:'Your Saturn period rewards patience; the interview window is good. To make firm decisions on timing, a one-on-one session with a Jeevan Niti astrologer can go deeper into your divisional charts and set personal remedies.',lifeDomain:'career',needsClarification:false,confidence:'medium'})}]}}]}),{status:200})};
  const r=await eng.createSemanticConsultation({geminiApiKey:'k',geminiModel:'m'},{message:'What should I focus on this month?',history:t,chart:chartC,language:'english'}).catch(e=>({error:e.message}));
  const last=JSON.stringify(seen[seen.length-1]?.contents||'');
  assert.match(last,/CONSULTATION MOMENT/);assert.match(last,/never as something you cannot do/);
  if(r.answer){assert.match(r.answer,/\*\*Jeevan Niti astrologers for this:\*\* \[/);assert.doesNotMatch(r.answer,/The natural next step is a one-on-one session/)}
});
