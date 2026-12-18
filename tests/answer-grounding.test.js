const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {calculateChart,calculateTransitTimeline}=require('../src/astrology/chart-engine');
const {verifyAnswer,buildVerifiedAnswer}=require('../src/ai/answer-grounding');

const rootDir=path.resolve(__dirname,'..');
// Artificial reference point solely for astronomical integration testing; not a person's birth record.
const profile={dob:'2000-01-01',time:'12:00',place:'Synthetic reference location',latitude:0,longitude:0,utcOffset:0};
const signName=p=>p.sign.match(/\(([^)]+)\)/)?.[1]||p.sign;

test('answer validation rejects false dignity and lordship claims while accepting corrections',async()=>{
  const chart={placements:{Jupiter:{sign:'Kanya (Virgo)',signIndex:5,house:1},Mercury:{sign:'Meena (Pisces)',signIndex:11,house:7}},derived:{planets:{Jupiter:{dignity:'neutral'}},lordships:{Mercury:[1,10]}}},payload={message:'Check my chart',chart};
  assert.ok(verifyAnswer('Jupiter is exalted in Virgo in the first house. Mercury rules the seventh house.',payload).length>=2);
  assert.deepEqual(verifyAnswer('Jupiter is not exalted in Virgo. Mercury rules the first and tenth houses.',payload),[]);
});

test('answer validation keeps natal D1 distinct from supplied D9 facts',async()=>{
  const chart={placements:{Jupiter:{sign:'Kanya (Virgo)',signIndex:5,house:1}},divisionalCharts:{D9:{placements:{Jupiter:{sign:'Karka (Cancer)',signIndex:3,house:3}}}}},payload={message:'Explain D1 and D9',chart};
  assert.deepEqual(verifyAnswer('In D9, Jupiter is in Cancer in the third house.',payload),[]);
  assert.ok(verifyAnswer('In D1, Jupiter is in Cancer.',payload).length>0);
});

test('annual transit claims require all calculated ingress and station dates',async()=>{
  const timeline=await calculateTransitTimeline({...profile,startDate:'2027-01-01',endDate:'2027-12-31',focusPlanets:['Jupiter']},{rootDir}),payload={message:'Jupiter in Cancer in 2027',requestedTransits:{focusPlanets:['Jupiter'],timeline}};
  assert.ok(verifyAnswer('Jupiter is in Cancer in 2027.',payload).length>0);
  const events=timeline.events.filter(event=>event.planet==='Jupiter'&&['sign-ingress','station','natal-conjunction'].includes(event.type)),answer=events.map(event=>`${event.planet} ${event.atLocal.slice(0,10)} ${event.toSign||event.sign} ${event.direction||event.state||''}`).join('. ');
  assert.deepEqual(verifyAnswer(answer,payload),[]);
});

test('requested Nakshatra transit claims require the complete calculated event sequence',async()=>{
  const timeline=await calculateTransitTimeline({...profile,startDate:'2027-01-01',endDate:'2027-12-31',focusPlanets:['Jupiter'],includeNakshatra:true},{rootDir}),payload={message:'Jupiter Nakshatra transits in 2027',requestedTransits:{focusPlanets:['Jupiter'],timeline}},answer=buildVerifiedAnswer(payload,[]);
  assert.ok(timeline.events.some(event=>event.type==='nakshatra-ingress'&&event.planet==='Jupiter'));
  assert.match(answer,/Nakshatra ingress/);
  assert.deepEqual(verifyAnswer(answer,payload),[]);
  assert.ok(verifyAnswer('Jupiter enters a new Nakshatra during 2027.',payload).length>0);
});

test('grounding fallback reports only calculated chart facts and verified timelines',async()=>{
  const chart=await calculateChart(profile,{rootDir,at:new Date('2026-12-01T00:00:00Z')}),timeline=await calculateTransitTimeline({...profile,startDate:'2027-01-01',endDate:'2027-12-31',focusPlanets:['Jupiter']},{rootDir}),payload={message:'Jupiter in Cancer in 2027',chart,requestedTransits:{focusPlanets:['Jupiter'],timeline}},answer=buildVerifiedAnswer(payload,['unsupported model claim']);
  assert.ok(answer.includes('Jupiter is in '+signName(chart.placements.Jupiter)));
  // Assert the calculated local dates rather than hard-coding a different timezone.
  for(const e of timeline.events.filter(x=>x.planet==='Jupiter'&&x.type==='sign-ingress')){
    const date=new Date(e.atLocal.slice(0,10)+'T00:00:00Z').toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'});
    assert.ok(answer.includes(date));
  }
  assert.match(answer,/stay close to what your chart actually shows/);
});

test('career grounding fallback gives a useful concise reading instead of a mismatch dump',async()=>{
  const chart=await calculateChart(profile,{rootDir,at:new Date('2026-12-01T00:00:00Z')}),payload={message:'I feel stuck in my career and want to understand the way forward.',chart},answer=buildVerifiedAnswer(payload,['unsupported model claim']);
  assert.ok(answer.includes(chart.dasha.mahadasha.lord+' Mahadasha'));
  assert.ok(answer.includes(chart.dasha.mahadasha.end));
  assert.match(answer,/Antardasha/);
  assert.match(answer,/Pratyantardasha/);
  assert.match(answer,/D10/);
  assert.match(answer,/Traditional references/);
  assert.doesNotMatch(answer,/I found a mismatch|won't build on the earlier interpretation/);
});

test('marriage grounding fallback explains delay without inventing timing',async()=>{
  const chart=await calculateChart(profile,{rootDir,at:new Date('2026-12-01T00:00:00Z')}),payload={message:'I want guidance about marriage timing and the delays I am facing.',chart},answer=buildVerifiedAnswer(payload,['unsupported model claim']);
  assert.match(answer,/marriage/);
  const seventhLord=Object.keys(chart.derived.lordships).find(p=>chart.derived.lordships[p].includes(7));
  assert.ok(answer.includes(seventhLord));
  assert.match(answer,/D9/);
  assert.match(answer,/No relevant calculated transit trigger/);
  assert.match(answer,/Traditional references/);
  assert.doesNotMatch(answer,/I found a mismatch|won't build on the earlier interpretation/);
});

test('timeline fallback is structured and explains what each transit means',async()=>{
  const chart=await calculateChart(profile,{rootDir,at:new Date('2026-12-01T00:00:00Z')}),timeline=await calculateTransitTimeline({...profile,startDate:'2027-01-01',endDate:'2027-12-31',focusPlanets:['Jupiter','Saturn','Rahu','Ketu']},{rootDir}),answer=buildVerifiedAnswer({message:'I need the predictions for 2027',chart,requestedTransits:{focusPlanets:['Jupiter','Saturn'],timeline}},[]);
  assert.match(answer,/\*\*Short answer\*\*/);
  assert.match(answer,/\| Date \| What happens \| What it means for you \|/);
  const transition=timeline.events.find(e=>e.type==='dasha-transition'&&e.level==='Mahadasha');
  if(transition)assert.ok(answer.includes('Mahadasha changes to '+transition.lord));
  assert.doesNotMatch(answer,/Pushback:/);
  assert.match(answer,/Traditional references/);
  assert.doesNotMatch(answer,/Let me stay close|calculation engine/);
});
