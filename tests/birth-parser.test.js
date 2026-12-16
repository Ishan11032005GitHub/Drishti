const test=require('node:test');
const assert=require('node:assert/strict');
const B=require('../birth-parser.js');
const cases=[
 ['I was born on 12 April 1992 at 8:30 pm in Raipur',{dob:'1992-04-12',time:'20:30',place:'Raipur'}],
 ['DOB: 05/11/1988, TOB: 06:15 AM, Place: New Delhi, India',{dob:'1988-11-05',time:'06:15',place:'New Delhi, India'}],
 ['my name is Asha Verma. born march 3rd, 1995, 11.45 pm, mumbai',{dob:'1995-03-03',time:'23:45',place:'mumbai',name:'Asha Verma'}],
 ['1990-01-01 14:20 Pune',{dob:'1990-01-01',time:'14:20',place:'Pune'}],
 ['generate my kundli: 7 Jan 2001, 5 am, Jaipur Rajasthan',{dob:'2001-01-07',time:'05:00',place:'Jaipur Rajasthan'}],
 ['born 22/07/1999 at midnight in Kolkata',{dob:'1999-07-22',time:'00:00',place:'Kolkata'}],
 ['28.6139, 77.2090 on 3 Feb 1990 at 7:10 pm',{dob:'1990-02-03',time:'19:10',latitude:28.6139,longitude:77.209}]
];
for(const [text,expected] of cases)test(`parses: ${text}`,()=>{const result=B.parse(text);for(const [key,value] of Object.entries(expected))assert.equal(result[key],value,key)});
test('bare replies are read as the missing birthplace only while awaiting details',()=>{assert.equal(B.parse('Raipur',{awaiting:true}).place,'Raipur');assert.equal(B.parse("it is in Lucknow, Uttar Pradesh",{awaiting:true}).place,'Lucknow, Uttar Pradesh');assert.equal(B.parse('Raipur').place,undefined)});
test('ordinary questions are not mistaken for birth details',()=>{const result=B.parse('will I get a job in 2026? my career is stuck');assert.equal(result.dob,undefined);assert.equal(result.place,undefined)});
test('details accumulate across messages and the missing list shrinks',()=>{let birth=B.merge(null,B.parse('12 April 1992'));assert.deepEqual(B.missing(birth),['name','exact birth time','birthplace']);birth=B.merge(birth,B.parse('8:30 am',{awaiting:true}));birth=B.merge(birth,B.parse('Raipur',{awaiting:true}));assert.deepEqual(B.missing(birth),['name']);birth=B.merge(birth,B.parse('Asha Verma',{awaiting:true,expect:B.expecting(birth)}));assert.deepEqual(B.missing(birth),[]);assert.deepEqual([birth.dob,birth.time,birth.place],['1992-04-12','08:30','Raipur'])});

test('trailing requests are not absorbed into the birthplace',()=>{
  assert.equal(B.parse('i was born on march 11 2005 at 7:20pm in raipur, give me overall chart reading').place,'raipur');
  assert.equal(B.parse('11 march 2005 7:20 pm raipur give me overall chart reading').place,'raipur');
});

test('coordinates are found after a comma-separated date and time',()=>{
  const r=B.parse('11 March 2005, 7:20 PM, 21.2514, 81.6296');
  assert.equal(r.dob,'2005-03-11');assert.equal(r.time,'19:20');assert.equal(r.latitude,21.2514);assert.equal(r.longitude,81.6296);
});

test('name, date, time and place are all required and asked for first',()=>{
  assert.deepEqual(B.missing(B.parse('11 March 2005, 7:20 PM, Raipur')),['name']);
  for(const text of ['Asha Verma, 11 March 2005, 7:20 PM, Raipur','my name is Asha, born 11 March 2005 at 7:20 PM in Raipur','I am Asha Verma, 11/03/2005 19:20 Raipur']){const r=B.parse(text);assert.deepEqual(B.missing(r),[],text);assert.match(r.name,/^Asha/);assert.equal(r.place,'Raipur')}
  assert.match(B.askMissing(B.parse('11 March 2005, 7:20 PM, Raipur')),/Still needed[^]*- \*\*Name\*\*/);
});

test('name before date without commas, and names starting with "In"',()=>{
  const out=require('../birth-parser.js').parse('Inder Arora 05 Dec 1988 8:50 PM Delhi',{});
  assert.equal(out.name,'Inder Arora');assert.equal(out.place,'Delhi');assert.equal(out.dob,'1988-12-05');assert.equal(out.time,'20:50');
});
test('multi-line birth message with a village and state',()=>{
  const out=require('../birth-parser.js').parse('12th June, 2007\n11:30 P.M.\nAnurag\nEkangarsrai, Bihar, India',{});
  assert.equal(out.name,'Anurag');assert.equal(out.place,'Ekangarsrai, Bihar, India');assert.equal(out.time,'23:30');
});

test('parses varied natural messages',()=>{
  const P=require('../birth-parser.js');
  const a=P.parse('Karan 7 Nov 1988 5 in the morning Chandigarh',{});assert.equal(a.time,'05:00');assert.equal(a.place,'Chandigarh');
  const b=P.parse('John Smith 1985/07/04 3:15 pm New York, USA',{});assert.equal(b.name,'John Smith');assert.equal(b.place,'New York, USA');
  const c=P.parse('born 28 feb 1992 8am bhopal, name aman verma',{});assert.equal(c.name,'aman verma');assert.equal(c.place,'bhopal');
  const d=P.parse('Rahul, 1990-05-17, 14:05, Pune, Maharashtra, India',{});assert.equal(d.place,'Pune, Maharashtra, India');
});
test('offline city search covers world cities',()=>{
  const {searchOffline}=require('../src/astrology/offline-cities');
  assert.equal(searchOffline('Raipur')[0].timeZone,'Asia/Kolkata');
  assert.equal(searchOffline('Lisbon')[0].timeZone,'Europe/Lisbon');
  assert.ok(searchOffline('São Paulo').length>0);
});

test('ashtakoota matching totals and flags doshas',()=>{
  const {match}=require('../src/astrology/matching');
  const chart=(moonSign,nak,marsHouse=3)=>({moonSign,nakshatra:{name:nak},placements:{Mars:{house:marsHouse}}});
  const r=match(chart('Aries','Ashwini'),chart('Aries','Ashwini'));
  assert.equal(r.max,36);assert.equal(r.kootas.find(k=>k.name==='Nadi').score,0);
  const good=match(chart('Aries','Ashwini'),chart('Taurus','Rohini'));
  assert.ok(good.total>0&&good.total<=36);assert.equal(good.kootas.length,8);
});
