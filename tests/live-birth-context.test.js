const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const P=require('../prediction-evidence'),B=require('../birth-parser');
const init=fs.readFileSync(require.resolve('../live-init.js'),'utf8');
const native={name:'Synthetic Native',dob:'1992-04-12',time:'08:30',place:'Fixture City, Fixture State, India',latitude:21,longitude:81,timeZone:'Asia/Kolkata',utcOffset:5.5};
function fixtureChart(){
 return {utc:'1992-04-12T03:00:00.000Z',ascendant:{sign:'Virgo',degree:12},moonSign:'Pisces',nakshatra:{name:'Uttara Bhadrapada',pada:3},placements:{Sun:{sign:'Aries',house:8},Moon:{sign:'Pisces',longitude:340,house:7}},derived:{lordships:{}},dasha:{}};
}
function fixture({state={},session={id:'fixture',turns:[]},draft=null,fetch}={}){
 let config,cleared=0,saved=0;
 const ctx={state,session,window:{DrishtiPrediction:P,DrishtiBirth:B,DrishtiLive:{init(c){config=c}}},
 document:{querySelector(){return null}},AbortSignal,getActiveBirthDraft(){return draft},clearActiveBirthDraft(){cleared++;draft=null},persist(){saved++},offsetForTimeZone(){return 5.5},
 fetch:fetch||(()=>{throw Error('unexpected network request')})};
 vm.createContext(ctx);vm.runInContext(init,ctx);
 return {ctx,config,counts:()=>({cleared,saved})};
}
test('active birth profile is available whether or not the Kundli exists',async()=>{
 for(const chart of [null,fixtureChart()]){
   const h=fixture({state:{...native,chart}}),b=await h.config.tools.get_birth_context({});
   assert.equal(b.profile.name,native.name);assert.equal(b.profile.dateOfBirth,native.dob);assert.equal(b.profile.birthTime,native.time);assert.equal(b.profile.birthplace,native.place);
   assert.equal(b.completeBirthDetails,true);assert.equal(b.chartAvailable,!!chart);assert.equal(b.missingRequired.length,0);
   assert.match(h.config.getContext(),/Date of birth: 1992-04-12; Exact local birth time: 08:30/);
   assert.match(h.config.getContext(),chart?/Calculated natal chart: available/:/Calculated natal chart: not yet available/);
 }
});
test('partial typed birth context preserves known fields, identifies only missing ones, and avoids calculation',async()=>{
 const h=fixture({state:{name:'Synthetic Native'},draft:{name:'Synthetic Native',dob:'1992-04-12',time:'08:30'}});
 const b=h.config.getBirthContext();
 assert.equal(b.profile.dateOfBirth,'1992-04-12');assert.equal(b.profile.birthTime,'08:30');assert.equal(b.profile.birthplace,null);
 assert.deepEqual(Array.from(b.missingRequired),['birthplace']);
 await assert.rejects(h.config.tools.get_natal_chart({}),/Ask only for: birthplace/);
});
test('conflicting typed draft does not inherit a different native’s missing time or birthplace',()=>{
 const h=fixture({state:{name:'Previous Native',time:'03:00',place:'Previous City',utcOffset:5.5},draft:{name:'New Native',dob:'2001-01-02'}});
 const b=h.config.getBirthContext();
 assert.equal(b.profile.name,'New Native');assert.equal(b.profile.birthTime,null);assert.equal(b.profile.birthplace,null);
});
test('legacy explicit birth details are recovered only from the current user chat and marked unconfirmed',async()=>{
 const h=fixture({session:{id:'fixture',turns:[{role:'guide',text:'Example: Other Person, 1 January 1990, 8:00 AM, London'},{role:'user',text:'My birth details: name: Synthetic Native\nDOB: 12 April 1992\nTime: 8:30 AM\nPlace: Raipur, Chhattisgarh'}]}});
 const b=h.config.getBirthContext();
 assert.equal(b.profile.dateOfBirth,'1992-04-12');assert.equal(b.profile.birthTime,'08:30');
 assert.match(b.source,/earlier user message/);
 await assert.rejects(h.config.tools.get_natal_chart({}),/confirm\/save/);
 const empty=fixture({session:{id:'new',turns:[{role:'guide',text:'Example: Other Person, 1 January 1990, 8:00 AM, London'},{role:'user',text:'Will Jupiter transit on 2027-01-05 at 08:00?'}]}});
 assert.equal(empty.config.getBirthContext().profile.dateOfBirth,null);
});
test('complete saved context calculates the chart once through the existing ephemeris endpoint',async()=>{
 let calls=0;
 const h=fixture({state:{...native},fetch:async(url,options)=>{
   assert.equal(url,'/api/chart');calls++;const payload=JSON.parse(options.body);
   assert.equal(payload.dob,native.dob);assert.equal(payload.time,native.time);assert.equal(payload.place,native.place);assert.equal(payload.utcOffset,5.5);
   return{ok:true,json:async()=>({ok:true,chart:fixtureChart()})};
 }});
 const [a,b]=await Promise.all([h.config.tools.get_natal_chart({}),h.config.tools.get_natal_chart({})]);
 assert.equal(calls,1);assert.equal(a.birth.chartAvailable,true);assert.equal(b.birth.chartAvailable,true);
 assert.match(a.calculatedChartContext,/Lagna Virgo/);assert.match(a.calculatedChartContext,/VIMSHOTTARI DASHA/);
 assert.equal(h.counts().saved,1);
});
test('delayed chart calculation cannot update a different active consultation',async()=>{
 let release,started;const ready=new Promise(r=>started=r);
 const h=fixture({state:{...native},fetch:async()=>{started();return await new Promise(r=>release=r)}});
 const request=h.config.tools.get_natal_chart({});await ready;
 h.ctx.session={id:'another',turns:[]};h.ctx.state={name:'Other Native'};
 release({ok:true,json:async()=>({ok:true,chart:fixtureChart()})});
 await assert.rejects(request,/Active birth profile changed/);
 assert.equal(h.ctx.state.name,'Other Native');assert.equal(h.ctx.state.chart,undefined);assert.equal(h.counts().saved,0);
});
test('an ambiguous location is not silently selected for automatic calculation',async()=>{
 let calls=0;
 const h=fixture({state:{name:native.name,dob:native.dob,time:native.time,place:'Fixture City'},fetch:async(url)=>{
   calls++;assert.match(url,/api\/locations/);return {ok:true,json:async()=>({ok:true,locations:[{label:'Fixture City, One, India',latitude:21,longitude:81,timeZone:'Asia/Kolkata'},{label:'Fixture City, Two, India',latitude:22,longitude:82,timeZone:'Asia/Kolkata'}]})};
 }});
 await assert.rejects(h.config.tools.get_natal_chart({}),/ambiguous/);
 assert.equal(calls,1);assert.equal(h.ctx.state.chart,undefined);
});
