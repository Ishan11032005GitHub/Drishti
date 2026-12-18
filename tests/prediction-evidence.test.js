const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const P=require('../prediction-evidence');
const {preparePrediction,personalizationIssues}=require('../src/ai/consultation-engine');
function chart({md='Mercury',ad='Venus',pd='Jupiter',mercuryHouse=10,venusHouse=11}={}){
 const placements={Mercury:{house:mercuryHouse,sign:'Gemini'},Venus:{house:venusHouse,sign:'Cancer'},Jupiter:{house:7,sign:'Pisces'},Saturn:{house:6,sign:'Aquarius'},Moon:{house:2,sign:'Libra'},Sun:{house:9,sign:'Taurus'},Mars:{house:3,sign:'Scorpio'},Rahu:{house:1,sign:'Virgo'},Ketu:{house:7,sign:'Pisces'}};
 return {placements,derived:{lordships:{Mercury:[1,10],Venus:[2,9],Jupiter:[4,7],Saturn:[5,6],Moon:[11],Sun:[12],Mars:[3,8]},aspects:[],planets:{Mercury:{dignity:'own',retrograde:false},Venus:{dignity:'neutral'}}},dasha:{at:'2026-12-18',mahadasha:{lord:md,start:'2020-01-01',end:'2037-01-01'},antardasha:{lord:ad,start:'2026-01-01',end:'2028-01-01'},pratyantardasha:{lord:pd,start:'2026-11-01',end:'2027-02-01'}},divisionalCharts:{D10:{ascendant:{sign:'Aquarius'},placements:{Mercury:{sign:'Gemini',house:5},Saturn:{sign:'Scorpio',house:10}}},D9:{ascendant:{sign:'Aries'},placements:{Jupiter:{sign:'Cancer',house:4},Venus:{sign:'Taurus',house:2}}}}};
}
const snapshot={targetUtc:'2026-12-18T12:00:00Z',placements:{Jupiter:{sign:'Cancer',natalLagnaHouse:11,natalMoonHouse:10},Saturn:{sign:'Pisces',natalLagnaHouse:7,natalMoonHouse:6},Rahu:{sign:'Aquarius',natalLagnaHouse:6}}};
test('career reading uses real lords, all Dasha levels, D10 and targeted transits',()=>{
 const e=P.build({chart:chart(),message:'Will I get a job?',transit:snapshot});
 assert.equal(e.event,'employment');assert.deepEqual(e.supportingHouses,[2,6,10,11]);
 assert.equal(e.divisional.key,'D10');assert.equal(e.dashaLevels.length,3);
 assert.equal(e.dashaLevels[0].lord,'Mercury');assert.deepEqual(e.dashaLevels[0].ownedHouses,[1,10]);
 assert.deepEqual(e.dashaLevels[1].directSupporting,[2,11]);
 assert.deepEqual(e.relevantTransits.find(x=>x.planet==='Jupiter').aspectedHouses,[3,5,7]);
 assert.deepEqual(e.relevantTransits.find(x=>x.planet==='Rahu').aspectedHouses,[]);
 assert.ok(P.format(e).includes('Mercury Mahadasha'));assert.ok(P.format(e).includes('Brihat Parashara Hora Shastra'));
 assert.ok(!P.format(e).includes('Pushback:'));
});
test('identical question for distinct charts yields different support and Dasha evidence',()=>{
 const a=P.build({chart:chart(),message:'Marriage timing',transit:snapshot}),b=P.build({chart:chart({md:'Saturn',ad:'Mars',pd:'Mercury',mercuryHouse:8,venusHouse:12}),message:'Marriage timing',transit:snapshot});
 assert.notDeepEqual(a.directSupporting,b.directSupporting);assert.notEqual(P.format(a),P.format(b));
 assert.equal(a.divisional.key,'D9');assert.equal(a.primaryHouse,7);assert.match(P.format(a),/Natal Jupiter, lord of/);assert.equal(b.dashaLevels[0].lord,'Saturn');
 assert.doesNotMatch(P.format(b),/Mercury Mahadasha/);
 assert.ok(b.directOpposing.length>0);
});
test('question routing retains event for follow-up and distinguishes adjacent life areas',()=>{
 assert.equal(P.classify('When will it happen?','career',[{role:'user',content:'Can I switch my job?'}]),'job_change');
 assert.equal(P.classify('Can I study abroad?'),'foreign_education');
 assert.equal(P.classify('What is marriage in astrology?'),null);
 assert.equal(P.classify('When is Jupiter transit?'),null);
 assert.equal(P.classify('How is my married life?'),'marital_disputes');
});
test('missing chart and missing transit never produce invented positions or dates',()=>{
 assert.equal(P.build({chart:{placements:{}},message:'When will I get married?'}),null);
 const e=P.build({chart:chart(),message:'When will I get married?',transit:snapshot,unavailable:true});
 assert.equal(e.relevantTransits.length,0);assert.equal(e.transitAsOf,null);assert.equal(e.transitStatus,'unavailable');
 assert.match(P.format(e),/ephemeris was unavailable/);assert.doesNotMatch(P.format(e),/transiting Jupiter|confirmed date/);
});
test('timeline reading preserves actual transit date and period overlap',()=>{
 const c=chart(),timeline={startDate:'2027-01-01',activeDashaAtStart:c.dasha,startPositions:{Jupiter:{sign:'Cancer',houses:{fromNatalLagna:11,fromNatalMoon:10}}},events:[{type:'sign-ingress',planet:'Jupiter',toSign:'Leo',atLocal:'2027-06-26T12:00:00+05:30',houses:{fromNatalLagna:10},dasha:c.dasha}]};
 const e=P.build({chart:c,message:'Job in 2027',timeline});
 assert.equal(e.timedEvents[0].date,'2027-06-26T12:00:00+05:30');assert.ok(e.timedEvents[0].supporting.includes(10));assert.equal(e.timedEvents[0].antardasha.lord,'Venus');
 assert.equal(e.transitStatus,'timeline');assert.equal(e.relevantTransits[0].occupiedHouse,11);
});
test('source references are selected by concept and distinguish provided Nadi catalogue',()=>{
 const references=P.referenceSources('transit and dasha');
 assert.ok(references.some(s=>s.title.includes('Phaladeepika')));
 assert.ok(references.some(s=>s.title.includes('Brihat Parashara')));
 assert.ok(!references.some(s=>s.id==='nadi'));
 assert.match(P.SOURCES.nadi.rule,/project’s supplied catalogue/);
});
test('server rejects generic forecasts and shares source-specific evidence with the model',()=>{
 const payload=preparePrediction({chart:chart(),message:'Will I get a job?',transit:snapshot});
 assert.equal(payload.predictionEvidence.event,'employment');
 assert.ok(personalizationIssues('Good things are coming. Keep working hard.',payload).length>=3);
 assert.equal(personalizationIssues('Mercury Mahadasha and Venus Antardasha activate house 10.',payload).length,0);
});
test('the same browser module is loaded before both voice and video initialization',()=>{
 const source=fs.readFileSync(require.resolve('../prediction-evidence'),'utf8'),ctx={};vm.createContext(ctx);vm.runInContext(source,ctx);
 assert.ok(ctx.DrishtiPrediction.build);assert.equal(ctx.DrishtiPrediction.build({chart:chart(),message:'Promotion?'}).event,'promotion');
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8'),init=fs.readFileSync(require.resolve('../live-init.js'),'utf8'),voice=fs.readFileSync(require.resolve('../live-voice.js'),'utf8');
 assert.ok(html.indexOf('prediction-evidence.js')<html.indexOf('live-init.js'));
 assert.match(init,/predictionEvidence = window.DrishtiPrediction.build/);assert.match(voice,/PERSONAL PREDICTION/);assert.match(voice,/get_jyotish_sources/);
});

test('traditional references form a separate bullet list in text, not spoken consultation',()=>{
 const evidence=P.build({chart:chart(),message:'Will I get a job?',transit:snapshot});
 const refs=P.sourceLinks(evidence),lines=refs.split('\n');
 assert.equal(lines[0],'**Traditional references:**');
 assert.equal(lines.length,8);
 assert.ok(lines.slice(1).every(line=>/^\- \[.+\]\(https:\/\/[^)]+\)$/.test(line)));
 assert.match(lines.at(-1),/Umang Taneja/);
 assert.doesNotMatch(refs,/ · /);
 assert.ok(P.format(evidence).endsWith(refs));
 assert.doesNotMatch(P.format(evidence,{spoken:true}),/Traditional references:|https:\/\/|\n- /);
});
test('reference list renders semantic bullets for new and saved chats, with curated links only',()=>{
 const node=tag=>({tag,children:[],textContent:'',appendChild(child){this.children.push(child);return child}});
 const ctx={URL,document:{createDocumentFragment:()=>node('fragment'),createElement:node,createTextNode(text){return {tag:'#text',textContent:text}}},DrishtiPrediction:P};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync(require.resolve('../chat-format.js'),'utf8'),ctx);
 const formatter=ctx.DrishtiFormat,evidence=P.build({chart:chart(),message:'Will I get a job?',transit:snapshot});
 const refs=P.sourceLinks(evidence),legacy=refs.replace(':**\n- ',':** ').replace(/\n- /g,' · ');
 for(const text of [refs,legacy]){
   assert.ok(formatter.isRich(text));
   const dom=formatter.render(text),heading=dom.children[0],list=dom.children[1];
   assert.equal(heading.className,'msg-heading');
   assert.equal(list.tag,'ul');assert.equal(list.children.length,7);
   assert.ok(list.children.every(li=>li.tag==='li'&&li.children[0]?.tag==='a'));
   assert.equal(list.children.at(-1).children[0].href,P.SOURCES.nadi.url);
   assert.match(list.children.at(-1).children[0].textContent,/Publisher’s methodology description/);
   assert.equal(list.children.at(-1).children[0].rel,'noopener noreferrer');
 }
 const unsafe=formatter.render('**Traditional references:**\n- [Unknown](https://example.com/evil)\n- [Spoofed](https://www.siva.sh/unknown)');
 assert.ok(unsafe.children[1].children.every(li=>li.children[0].tag==='#text'));
 const existing=formatter.render('- [Book a slot](https://jeevaniti.com/pages/astrologer-test)');
 assert.equal(existing.children[0].children[0].children[0].tag,'a');
});
