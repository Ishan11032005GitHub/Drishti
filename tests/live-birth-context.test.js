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


const call=(turn=0,callId=1,isCurrent=()=>true)=>({turn,callId,isCurrent});
const verifiedCity={label:'Fixture City, Fixture State, India',latitude:21,longitude:81,timeZone:'Asia/Kolkata'};
const ok=data=>({ok:true,json:async()=>({ok:true,...data})});
test('spoken birth details accumulate, require separate verbal confirmation and save an actual chart',async()=>{
 const calls=[],h=fixture({fetch:async(url,opts)=>{
   calls.push(url);
   if(url.startsWith('/api/locations'))return ok({locations:[verifiedCity]});
   assert.equal(url,'/api/chart');
   const payload=JSON.parse(opts.body);
   assert.deepEqual(payload,{name:native.name,dob:native.dob,time:native.time,place:native.place,latitude:21,longitude:81,timeZone:'Asia/Kolkata',utcOffset:5.5});
   return ok({chart:fixtureChart()});
 }});
 const save=h.config.tools.save_spoken_birth_details;
 const a=await save({action:'stage',name:native.name,dateOfBirth:native.dob},call());
 assert.equal(a.status,'missing_details');
 assert.deepEqual(Array.from(a.missingRequired),['exact birth time','birthplace']);
 assert.equal(h.ctx.state.dob,undefined);
 const b=await save({action:'stage',birthTime:native.time,birthplace:'Fixture City'},call(1));
 assert.equal(b.status,'confirmation_required');assert.equal(b.profile.dateOfBirth,native.dob);
 assert.equal((await save({action:'confirm',confirmationId:b.confirmationId},call(1))).status,'confirmation_required');
 assert.equal((await save({action:'confirm',confirmationId:b.confirmationId},call(2,77))).status,'confirmation_required');
 assert.equal(calls.length,0);
 await assert.rejects(h.config.tools.get_natal_chart({}),/pending/);
 const c=await save({action:'confirm',confirmationId:b.confirmationId},call(2));
 assert.equal(c.status,'saved');assert.equal(c.birth.chartAvailable,true);
 assert.equal(h.ctx.state.dob,native.dob);assert.equal(h.ctx.state.place,native.place);
 assert.equal(h.counts().saved,1);assert.equal(calls.length,2);
 assert.match((await h.config.tools.get_natal_chart({})).calculatedChartContext,/Lagna Virgo/);
 assert.equal(calls.length,2);
});
test('spoken corrections never use stale charts or silently merge a different native',async()=>{
 const h=fixture({state:{...native,chart:fixtureChart()}}),save=h.config.tools.save_spoken_birth_details;
 assert.equal((await save({action:'stage',name:'Different Person',subject:'other'},call())).status,'different_native');
 assert.equal((await save({action:'stage',dateOfBirth:'2001-02-01'},call())).status,'clarify_identity');
 const d=await save({action:'stage',birthTime:'09:30',correction:true},call());
 assert.equal(d.profile.birthTime,'09:30');assert.equal(h.config.getBirthContext().chartAvailable,false);
 assert.equal((await save({action:'stage',name:'Different Person'},call(1))).status,'clarify_identity');
 await assert.rejects(h.config.tools.get_natal_chart({}),/pending/);
 await save({action:'cancel'},call(2));
 assert.equal(h.config.getBirthContext().chartAvailable,true);assert.equal(h.ctx.state.time,native.time);
});
test('spoken invalid calendar date or unclear time is rejected without guessing',async()=>{
 const h=fixture(),save=h.config.tools.save_spoken_birth_details;
 for(const data of [{dateOfBirth:'2023-02-29'},{birthTime:'8:30'},{birthTime:'24:00'},{dateOfBirth:'2020-04-31'}]){
  const r=await save({action:'stage',...data},call());assert.equal(r.status,'invalid_details');
 }
 assert.equal(h.counts().saved,0);
});
test('spoken ambiguous cities require verbal resolution; historical London DST applied',async()=>{
 const london={label:'London, England, United Kingdom',latitude:51.5,longitude:-0.12,timeZone:'Europe/London'};
 const canada={label:'London, Ontario, Canada',latitude:42.98,longitude:-81.25,timeZone:'America/Toronto'};
 let savedPayload;
 const h=fixture({fetch:async(url,opts)=>url.startsWith('/api/locations')?ok({locations:[london,canada]}):(savedPayload=JSON.parse(opts.body),ok({chart:fixtureChart()}))});
 const save=h.config.tools.save_spoken_birth_details;
 let d=await save({action:'stage',dateOfBirth:'1997-06-18',birthTime:'23:55',birthplace:'London'},call());
 let r=await save({action:'confirm',confirmationId:d.confirmationId},call(1));
 assert.equal(r.status,'clarify_birthplace');assert.equal(r.choices.length,2);assert.equal(savedPayload,undefined);
 d=await save({action:'stage',birthplace:london.label},call(2));
 r=await save({action:'confirm',confirmationId:d.confirmationId},call(3));
 assert.equal(r.status,'saved');assert.equal(savedPayload.utcOffset,1);assert.equal(savedPayload.timeZone,'Europe/London');
});
test('spoken chart request cannot persist into a switched consultation or cancelled call',async()=>{
 for(const change of ['switch','cancel']){
  let release,started,active=true;const ready=new Promise(r=>started=r);
  const h=fixture({fetch:async(url)=>url.startsWith('/api/locations')?ok({locations:[verifiedCity]}):(started(),await new Promise(r=>release=r))});
  const save=h.config.tools.save_spoken_birth_details,d=await save({action:'stage',dateOfBirth:native.dob,birthTime:native.time,birthplace:native.place},call());
  const request=save({action:'confirm',confirmationId:d.confirmationId},call(1,1,()=>active));await ready;
  if(change==='switch'){h.ctx.session={id:'other',turns:[]};h.ctx.state={name:'Other Native'};}else active=false;
  release(ok({chart:fixtureChart()}));
  assert.equal((await request).status,'calculation_unavailable');assert.equal(h.counts().saved,0);
  assert.equal(h.ctx.state.chart,undefined);
 }
});
test('without a birth chart, transits and today\'s sky still come from the ephemeris, marked as not personal',async()=>{
 const calls=[];const transit={engine:'swiss',placements:{Jupiter:{sign:'Simha (Leo)',degree:3.2,longitudeSpeed:-0.05},Rahu:{sign:'Makara (Capricorn)',degree:28,longitudeSpeed:-0.05}}};
 const h=fixture({state:{},fetch:async(url,o)=>{calls.push([url,JSON.parse(o.body)]);return {ok:true,json:async()=>({ok:true,transit})}}});
 h.ctx.transitRequestBody=(date,time)=>({astrologyMode:'vedic',date,time,dob:undefined,place:undefined,latitude:undefined,longitude:undefined,utcOffset:5.5,natalReferenceSigns:undefined});
 const r=await h.config.tools.get_transits({date:'2026-12-21'});
 assert.equal(r.personal,false);assert.equal(r.positions.Jupiter.sign,'Simha (Leo)');assert.equal(r.positions.Rahu.retrograde,true);
 assert.equal(calls[0][0],'/api/transits');assert.equal(calls[0][1].latitude,28.6139);
 await h.config.refreshSky();assert.match(h.config.getSky(),/Jupiter in Simha \(Leo\) 3\.2° \(retrograde\); Rahu in Makara \(Capricorn\)/);
});
