const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {calculateFineVimshottari,calculateVimshottari,calculateVimshottariTimeline,subperiods}=require('../src/astrology/vimshottari');
const {createSemanticConsultation,isFineDashaQuery,personalizationIssues}=require('../src/ai/consultation-engine');
const {appendFineDasha,getFineDashaLine,stripFineDashaLine,FINE_MARKER}=require('../src/ai/fine-dasha');
// Entirely synthetic astronomical reference instant and longitude.
const birth=new Date('2000-01-01T00:00:00Z'),at=new Date('2000-01-01T00:01:00Z');
const chart={utc:birth.toISOString(),placements:{Moon:{longitude:0,house:1}}};
const payload={message:'Which is my current Sookshma and Prana Dasha?',chart,conversation:{channel:'chat'}};
test('fine periods are exact recursive subdivisions using canonical planetary proportions',()=>{
 const d=calculateFineVimshottari(0,birth,at);
 assert.equal(d.sookshma.lord,'Ketu');assert.equal(d.prana.lord,'Ketu');
 assert.ok(new Date(d.sookshma.startUtc)<=at&&at<new Date(d.sookshma.endUtc));
 assert.ok(new Date(d.prana.startUtc)<=at&&at<new Date(d.prana.endUtc));
 const mahaEnd=new Date(birth.getTime()+7*365.2425*86400000);
 const ad=subperiods('Ketu',birth,mahaEnd)[0],pd=subperiods('Ketu',ad.start,ad.end)[0],sd=subperiods('Ketu',pd.start,pd.end)[0],prana=subperiods('Ketu',sd.start,sd.end)[0];
 assert.equal(d.sookshma.endUtc,sd.end.toISOString());assert.equal(d.prana.endUtc,prana.end.toISOString());
 const later=calculateFineVimshottari(0,birth,new Date(prana.end.getTime()+1000));
 assert.equal(later.prana.lord,'Venus');
});
test('standard chart and event timelines remain restricted to the three predictive levels',()=>{
 const upper=calculateVimshottari(0,birth,at);assert.equal(upper.sookshma,undefined);assert.equal(upper.prana,undefined);
 const t=calculateVimshottariTimeline(0,birth,at.getTime(),at.getTime()+86400000*30);
 assert.equal(t.activeAtStart.sookshma,undefined);
 assert.ok(t.transitions.every(x=>['Mahadasha','Antardasha','Pratyantardasha'].includes(x.level)));
});
test('text-only line gives both active lords, definitions and timestamp, no event claims',()=>{
 const line=getFineDashaLine(payload,at);
 assert.equal(line.split('\n').length,1);assert.match(line,/Sookshma Dasha: Ketu/);assert.match(line,/Prana Dasha: Ketu/);
 assert.match(line,/2000-01-01 00:01 UTC/);assert.doesNotMatch(line,/will happen|prediction|house \d/);
 assert.equal(getFineDashaLine({...payload,conversation:{channel:'voice'}},at),'');
 assert.equal(getFineDashaLine({...payload,conversation:{channel:'video'}},at),'');
});
test('only Dasha-related written consultations append a single line; voice and video are unchanged',()=>{
 const plan={answer:'Your current Mahadasha is Ketu.'};
 const e=appendFineDasha(plan,payload,at);
 assert.equal(e.answer.split(FINE_MARKER).length,2);
 assert.equal(appendFineDasha(e,payload,at).answer,e.answer);
 assert.equal(stripFineDashaLine(e.answer),plan.answer);
 assert.deepEqual(appendFineDasha(plan,{...payload,conversation:{channel:'voice'}},at),plan);
 assert.deepEqual(appendFineDasha(plan,{...payload,conversation:{channel:'video'}},at),plan);
 assert.equal(appendFineDasha({answer:'Hello!'},{...payload,message:'Hello'},at).answer,'Hello!');
});
test('direct text requests do not call the language model; no personal claims without chart',async()=>{
 assert.equal(isFineDashaQuery(payload),true);
 assert.equal(isFineDashaQuery({...payload,conversation:{channel:'voice'}}),false);
 assert.equal(isFineDashaQuery({...payload,message:'Will my career improve because of Prana Dasha?'}),false);
 const result=await createSemanticConsultation({geminiApiKey:''},payload);
 assert.equal(result.intent,'descriptive-vimshottari');assert.match(result.answer,/Prana Dasha:/);
 const missing=await createSemanticConsultation({geminiApiKey:''},{...payload,chart:null});
 assert.equal(missing.needsClarification,true);assert.match(missing.answer,/calculated birth chart/);
});
test('model-generated fine period claims are rejected rather than used as predictions',()=>{
 assert.ok(personalizationIssues('Prana Dasha will bring a promotion.',payload).length);
 assert.ok(personalizationIssues('Sookshma Dasha is currently Venus.',{...payload,conversation:{channel:'voice'}}).length);
});
test('speech surfaces remove the text-only line and explicitly use only upper levels',()=>{
 const init=fs.readFileSync(require.resolve('../live-init.js'),'utf8'),voice=fs.readFileSync(require.resolve('../live-voice.js'),'utf8'),app=fs.readFileSync(require.resolve('../app.js'),'utf8');
 assert.match(init,/startsWith\("\*\*Fine Vimshottari periods \(text only\):\*\*"\)/);
 assert.match(voice,/Spoken consultations use exactly the three predictive levels ending at Pratyantardasha/);
 assert.match(app,/startsWith\('\*\*Fine Vimshottari periods \(text only\):\*\*'\)/);
});
