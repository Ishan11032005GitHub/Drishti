/* Shared, original rule summaries for Vedic consultations. No book text is reproduced.
 * Classical whole-sign evidence and the supplied event catalogue remain separate.
 * Works in Node and in the browser, including both realtime call surfaces. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.DrishtiPrediction=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const SOURCES=Object.freeze({
  houses:{title:'Brihat Jataka — Varahamihira',section:'1.15, house meanings',url:'https://www.wisdomlib.org/hinduism/book/brihat-jataka-by-varahamihira-sanskrit-english/d/doc1501578.html',rule:'Interpret the life area through its relevant natal houses.'},
  lords:{title:'Brihat Parashara Hora Shastra',section:'Effects of the Bhava Lords; judgement of Bhavas',url:'https://www.siva.sh/brihat-parashara-hora-shastra/24',rule:'Read the natal lord of a house in relation to its placement and condition, rather than reading a sign alone.'},
  placements:{title:'Saravali — Kalyanavarma',section:'Chapter 30, planetary house effects',url:'https://indike.org/pramana/in.astro.hora.yavana.saravali.30',rule:'Planetary occupation of a natal house modifies the areas of life involved.'},
  dashas:{title:'Brihat Parashara Hora Shastra',section:'Chapter 47, Effects of Dashas',url:'https://www.siva.sh/brihat-parashara-hora-shastra/47',rule:'A period has the planet’s general nature, modified by its own chart placement and condition.'},
  dashaLords:{title:'Brihat Parashara Hora Shastra',section:'Chapter 48, distinctive effects of house-lord Dashas',url:'https://www.siva.sh/brihat-parashara-hora-shastra/48/6-10',rule:'Relate period lords to their house lordships and condition; distinguish the general from the chart-dependent results.'},
  vargas:{title:'Brihat Parashara Hora Shastra',section:'Chapter 7, Divisional Considerations',url:'https://www.siva.sh/brihat-parashara-hora-shastra/7',rule:'Consult the appropriate division alongside the Rashi chart; never substitute an absent division.'},
  gochara:{title:'Phaladeepika — Mantreswara',section:'Chapter 26, Gochara (transits)',url:'https://kundalivigyan.com/phaladeepika/26-gochar-phal',rule:'Read transit results through the natal reference, including the natal Moon; the application separately calculates Lagna-based aspects.'},
  phalaDasha:{title:'Phaladeepika — Mantreswara',section:'Chapter 19, Dasas and their effects',url:'https://www.wisdomlib.org/hinduism/book/phaladeepika-by-mantreswara-text-and-translation/d/doc1621591.html',rule:'Period results reflect the planet involved; do not apply a generic description without natal context.'},
  nadi:{title:'Nadi Astrology: Accurate Predictive Methodology — Umang Taneja',section:'Publisher’s methodology description; event combinations supplied by the Jeevan Niti team',url:'https://www.motilalbanarsidass.com/en-us/products/nadi-astrology-accurate-predictive-methodology',rule:'Compare multiple event houses and period/transit activation. The actual combinations below are the project’s supplied catalogue, not verified quotations from this book.'}
});
// [supporting houses, opposing houses, relevant division, karakas, life domain, possible manifestations]
// Opposing sets are included only where supplied explicitly; no mechanical negation is assumed.
const EVENTS={
 marriage:[[2,7,11],[1,6,10],'D9',['Venus','Jupiter'],'marriage','formal commitment or a concrete marriage discussion'],
 love:[[5,11],[],'D9',['Venus'],'marriage','a romantic connection or increased reciprocity'],
 love_marriage:[[2,5,7,11],[1,6,10],'D9',['Venus','Jupiter'],'marriage','a relationship moving toward family involvement and commitment'],
 marital_disputes:[[6,7,12],[],'D9',['Venus','Mars'],'marriage','disagreement, boundary-setting or a need to renegotiate expectations'],
 employment:[[2,6,10,11],[],'D10',['Saturn','Mercury','Sun'],'career','an employment opportunity, interview progression or a new assignment'],
 promotion:[[2,6,10,11],[],'D10',['Sun','Saturn'],'career','increased responsibility, recognition or a promotion discussion'],
 business:[[2,7,10,11],[8,12],'D10',['Mercury','Saturn','Sun'],'business','client acquisition, partnership negotiations or commercial expansion'],
 salary:[[2,6,11],[],'D10',['Jupiter','Mercury'],'finance','a compensation discussion or improved earnings'],
 recognition:[[10,11],[],'D10',['Sun','Saturn'],'career','greater visibility or acknowledgement of work'],
 competition:[[3,6,11],[],'D24',['Mercury','Mars'],'education','a stronger opportunity to progress through a competitive selection process'],
 job_change:[[1,5,9],[],'D10',['Saturn','Mercury'],'career','a role change, new professional direction or departure from an existing routine'],
 transfer:[[3,10,12],[],'D10',['Saturn','Moon'],'career','a work-location or responsibility change'],
 retirement:[[1,5,9,12],[],'D10',['Saturn'],'career','a shift away from present professional responsibilities'],
 business_losses:[[8,12],[],'D10',['Mercury','Saturn'],'business','commercial pressure or a review of commitments and expenses'],
 wealth:[[2,11],[],'D2',['Jupiter','Venus'],'finance','an opportunity to build savings or resources'],
 financial_gains:[[2,6,11],[],'D2',['Jupiter','Mercury'],'finance','income through work or other earnings'],
 financial_losses:[[5,8,12],[],'D2',['Jupiter','Mercury'],'finance','expense pressure or a need to reassess risk'],
 debt:[[2,6,8,12],[],'D2',['Saturn','Mercury'],'finance','a focus on financial obligations and repayment planning'],
 education:[[4,9,11],[],'D24',['Mercury','Jupiter'],'education','academic continuity, a milestone or admission progress'],
 higher_education:[[4,5,9,11],[],'D24',['Jupiter','Mercury'],'education','advanced studies, specialization or academic completion'],
 childbirth:[[2,5,11],[1,4,10],'D7',['Jupiter'],'children','family planning and family responsibilities'],
 foreign_travel:[[3,9,12],[],'D4',['Rahu','Moon','Saturn'],'foreign','travel, relocation preparations or overseas connections'],
 foreign_settlement:[[3,9,12],[],'D4',['Rahu','Moon','Saturn'],'foreign','longer-term relocation discussions or preparations'],
 foreign_employment:[[3,9,12,2,6,10,11],[],'D10',['Rahu','Saturn','Mercury'],'foreign','overseas work applications or an international assignment'],
 foreign_education:[[2,4,5,9,11,3,12],[],'D24',['Jupiter','Mercury','Rahu'],'foreign','overseas education applications or study preparations'],
 return_home:[[2,4,11],[],'D4',['Moon'],'foreign','reconnection with family or a move toward home'],
 property:[[4,11,12],[],'D4',['Mars','Venus'],'family','housing plans or property discussions'],
 property_loan:[[4,6,11,12],[],'D4',['Mars','Venus'],'finance','housing finance discussions or budgeting'],
 property_sale:[[3,5,10],[],'D4',['Mars','Venus'],'family','a review of property ownership or sale plans'],
 residence_change:[[3,10,12],[],'D4',['Moon','Mars'],'family','a change of home or preparations for moving'],
 rental:[[4,6,11],[],'D4',['Mars','Venus'],'finance','a rental arrangement or discussion of property income'],
 property_disputes:[[4,6,8,12],[],'D4',['Mars','Saturn'],'family','disagreement about property or ownership responsibilities'],
 litigation:[[6,8,12],[],null,['Mars','Saturn'],'general','attention to conflict resolution and documentation'],
 legal_success:[[6,11],[],null,['Jupiter','Saturn'],'general','a focus on resolution and advocacy'],
 general:[[],[],null,[],'general','changes in the areas governed by the running periods']
};
const PATTERNS=[
 ['foreign_education',/foreign study|study abroad|foreign education|overseas education/iu],['foreign_employment',/foreign (?:job|work|employment)|work abroad|overseas (?:job|work)/iu],['foreign_settlement',/settle(?:ment)? abroad|foreign settlement|permanent relocation/iu],
 ['love_marriage',/love marriage|prem vivah/iu],['marital_disputes',/marital (?:dispute|conflict)|divorce|separation|marriage problems|married life/iu],['marriage',/\b(?:marriage|marry|married|wedding|spouse|shaadi|shadi|vivah|rishta)\b|विवाह|शादी/iu],['love',/\b(?:love|romance|relationship|dating|boyfriend|girlfriend|pyaar)\b|प्रेम/iu],
 ['job_change',/job (?:change|switch)|switch (?:my )?(?:jobs?|career)|change (?:my )?(?:job|career)|resign/iu],['promotion',/\bpromotion\b/iu],['salary',/salary|pay raise|increment|compensation/iu],['recognition',/recognition|professional visibility/iu],['transfer',/job transfer|work transfer/iu],['retirement',/retirement|retire/iu],['business_losses',/business loss/iu],['business',/\b(?:business|startup|enterprise|clients)\b/iu],['competition',/competition|competitive exam|entrance exam|gate exam|selection exam/iu],['employment',/\b(?:career|job|jobs|employment|hiring|interview|internship|profession|naukri|work|placement|offer)\b|नौकरी|करियर/iu],
 ['financial_losses',/financial loss|money loss/iu],['debt',/\b(?:debt|liabilities)\b/iu],['financial_gains',/financial gains|income|earnings/iu],['wealth',/\b(?:wealth|money|finance|financial|savings|dhan|paisa)\b|धन/iu],['higher_education',/higher education|master'?s|postgraduate|phd/iu],['education',/\b(?:education|studies|study|exam|admission|school|college|padhai)\b|पढ़ाई/iu],['childbirth',/childbirth|fertility|pregnancy|having (?:a )?child|children/iu],['return_home',/return (?:home|to india|to homeland)/iu],['foreign_travel',/\b(?:foreign|abroad|overseas|visa|travel|videsh)\b|विदेश/iu],
 ['property_disputes',/property dispute/iu],['property_loan',/property loan|home loan/iu],['property_sale',/sell (?:my )?(?:house|property)|property sale/iu],['residence_change',/move house|change (?:my )?(?:home|residence)|relocat/iu],['rental',/rent(?:al)? (?:income|property)/iu],['property',/\b(?:property|real estate|buy(?:ing)? (?:a )?house)\b/iu],['legal_success',/win (?:my |a )?(?:court|legal) case|favourable judgment/iu],['litigation',/litigation|lawsuit|legal case/iu]
];
const PRIMARY={marriage:7,love:5,love_marriage:7,marital_disputes:7,employment:10,promotion:10,business:7,salary:2,recognition:10,competition:6,job_change:10,transfer:10,retirement:10,business_losses:10,wealth:2,financial_gains:11,financial_losses:12,debt:6,education:4,higher_education:9,childbirth:5,foreign_travel:9,foreign_settlement:12,foreign_employment:10,foreign_education:9,return_home:4,property:4,property_loan:4,property_sale:4,residence_change:4,rental:4,property_disputes:4,litigation:6,legal_success:6};
const DOMAIN={career:'employment',marriage:'marriage',finance:'wealth',business:'business',foreign:'foreign_travel',education:'education',family:'general',children:'childbirth',wellbeing:'general',spirituality:'general'};
const AREAS={1:'self and initiative',2:'earnings, savings and family',3:'effort, communication and movement',4:'home, education and property',5:'study, creativity and romance',6:'service, work and competition',7:'partnerships and agreements',8:'shared obligations and change',9:'higher learning, mentors and travel',10:'career and public responsibility',11:'gains, networks and fulfilment',12:'expenses, distance and retreat'};
const THEMES={Sun:'authority and visibility',Moon:'emotional needs and home',Mars:'initiative and effort',Mercury:'learning, negotiation and communication',Jupiter:'learning, opportunity and mentorship',Venus:'relationships, agreements and comforts',Saturn:'responsibility and sustained effort',Rahu:'unfamiliar or unconventional opportunities',Ketu:'reassessment and detachment'};
const OFFSETS={Sun:[7],Moon:[7],Mercury:[7],Venus:[7],Mars:[4,7,8],Jupiter:[5,7,9],Saturn:[3,7,10]};
const valid=h=>Number.isInteger(h)&&h>=1&&h<=12, unique=items=>[...new Set(items.filter(valid))].sort((a,b)=>a-b), hits=(a,b)=>a.filter(h=>b.includes(h));
const aspects=(planet,h)=>valid(h)?(OFFSETS[planet]||[]).map(o=>(h+o-2)%12+1):[];
function classify(message,domain,history=[]){
 const q=String(message||'').trim();
 // Don't transform an educational or calculation-only question into a personal forecast.
 if(/^(?:what (?:is|are|does)|explain|define|how (?:does|do)|meaning of)\b/i.test(q)&&!/\b(?:my|me|i|native|mine|mere|meri|mera|mujhe)\b/i.test(q))return null;
 if(/\b(?:what|which|when)\b.{0,40}\b(?:sign|degree|nakshatra|transit|dasha)\b/i.test(q)&&!PATTERNS.some(([,r])=>r.test(q)))return null;
 for(const [event,re] of PATTERNS)if(re.test(q))return event;
 if(/\b(?:when|how soon|will it|what about|what next|and then|next year|kab|hoga|hogi|kya hoga|aur)\b/iu.test(q)){
   const prior=[...history].reverse().find(t=>t.role==='user'&&PATTERNS.some(([,r])=>r.test(t.content||t.text||'')));
   if(prior){const p=PATTERNS.find(([,r])=>r.test(prior.content||prior.text||''));if(p)return p[0];}
   if(DOMAIN[domain])return DOMAIN[domain];
 }
 return /\b(?:prediction|predictions|forecast|my (?:future|life|chart|kundli|horoscope|past|dasha)|native|year ahead|life reading|kundli reading)\b|मेरी कुंडली|भविष्य/iu.test(q)?'general':null;
}
function activation(chart,planet,rule){
 const p=chart.placements?.[planet];if(!p||!valid(p.house))return null;
 const owned=unique(chart.derived?.lordships?.[planet]||[]);
 const aspected=Array.isArray(chart.derived?.aspects)?unique(chart.derived.aspects.filter(a=>a.planet===planet&&OFFSETS[planet]&&a.fromHouse===p.house).map(a=>a.toHouse)):aspects(planet,p.house);
 const direct=unique([p.house,...owned]), all=unique([...direct,...aspected]);
 const conditions=chart.derived?.planets?.[planet]||{};
 const cancellation=(chart.derived?.cancellations||[]).find(c=>c.planet===planet);
 return {planet,sign:p.sign,occupiedHouse:p.house,ownedHouses:owned,aspectedHouses:aspected,dignity:conditions.dignity,combust:conditions.combust,retrograde:conditions.retrograde,theme:THEMES[planet],directSupporting:hits(rule[0],direct),directOpposing:hits(rule[1],direct),aspectSupporting:hits(rule[0],aspected),aspectOpposing:hits(rule[1],aspected),activatedHouses:all,cancellation:cancellation&&{status:cancellation.status,conditions:cancellation.conditions},conjunctions:(chart.derived?.conjunctions||[]).filter(c=>c.planets?.includes(planet)),yogas:(chart.derived?.yogas||[]).filter(y=>y.formingPlanet===planet)};
}
function transitEvidence(positions,rule){
 return Object.entries(positions||{}).flatMap(([planet,p])=>{
  const house=p.natalLagnaHouse??p.houseFromNatalLagna??p.houses?.fromNatalLagna;
  if(!valid(house))return[];
  const impacted=aspects(planet,house),relevant=hits(rule[0],unique([house,...impacted])),opposing=hits(rule[1],unique([house,...impacted]));
  return [{planet,sign:p.sign,occupiedHouse:house,fromMoon:p.natalMoonHouse??p.houseFromNatalMoon??p.houses?.fromNatalMoon,aspectedHouses:impacted,supporting:relevant,opposing,retrograde:p.retrograde??(Number.isFinite(p.longitudeSpeed)?p.longitudeSpeed<0:undefined),directContact:rule[0].includes(house)||rule[1].includes(house)}];
 }).sort((a,b)=>Number(b.directContact)-Number(a.directContact)||Number(rule[3].includes(b.planet))-Number(rule[3].includes(a.planet)));
}
function build({chart,event,message,domain,history,dasha,transit,timeline,unavailable}={}){
 if(!chart?.placements||!Object.values(chart.placements).some(p=>valid(p.house)))return null;
 const key=event&&Object.hasOwn(EVENTS,event)?event:classify(message,domain,history);
 if(!key)return null;
 const rule=EVENTS[key],periods=dasha||timeline?.activeDashaAtStart||chart.dasha||{};
 const levels=['mahadasha','antardasha','pratyantardasha'].flatMap(level=>{
  const p=periods[level],a=p&&activation(chart,p.lord,rule);return a?[{level,lord:p.lord,start:p.start,end:p.end,...a}]:[];
 });
 const scope=rule[0].length?unique([...rule[0],...rule[1]]):unique(levels.flatMap(l=>[l.occupiedHouse,...l.ownedHouses]));
 const relevantLords=Object.entries(chart.derived?.lordships||{}).filter(([,h])=>h.some(x=>scope.includes(x))||h.includes(PRIMARY[key])).sort((a,b)=>Number(b[1].includes(PRIMARY[key]))-Number(a[1].includes(PRIMARY[key]))).map(([p])=>p);
 const natal=[...new Set([...relevantLords,...rule[3],...Object.keys(chart.placements).filter(p=>scope.includes(chart.placements[p].house))])].map(p=>activation(chart,p,rule)).filter(Boolean);
 const division=rule[2]&&chart.divisionalCharts?.[rule[2]],divisional=division&&{key:rule[2],ascendant:division.ascendant?.sign,placements:[...new Set([...relevantLords,...rule[3],...levels.map(l=>l.lord)])].filter(p=>valid(division.placements?.[p]?.house)).map(planet=>({planet,sign:division.placements[planet].sign,house:division.placements[planet].house,dignity:division.derived?.planets?.[planet]?.dignity}))};
 const directSupporting=unique(levels.flatMap(l=>l.directSupporting)),directOpposing=unique(levels.flatMap(l=>l.directOpposing));
 const outcome=key==='general'?'period-specific themes':!levels.length?'Dasha unavailable':directSupporting.length&&directOpposing.length?'mixed direct Dasha activation':directSupporting.length?'direct supportive Dasha activation':directOpposing.length?'direct opposing Dasha activation':'no direct event-house activation in the supplied periods';
 const src=['houses','lords','placements',...(levels.length?['dashas','dashaLords','phalaDasha']:[]),...(divisional?.placements.length?['vargas']:[]),...(!unavailable&&(timeline||transit)?['gochara']:[]),...(key!=='general'?['nadi']:[])];
 const positions=unavailable?null:timeline?.startPositions||transit?.placements||transit?.positions;
 const candidates=transitEvidence(positions,rule).filter(t=>key==='general'||t.supporting.length||t.opposing.length);
 const timedEvents=unavailable?[]:(timeline?.events||[]).flatMap(e=>{
   if(!e.dasha||!['sign-ingress','station','natal-conjunction','dasha-transition'].includes(e.type))return[];
   const lord=e.dasha.antardasha?.lord,a=lord&&activation(chart,lord,rule);
   const h=e.houses?.fromNatalLagna,affected=unique([h,...aspects(e.planet,h)]);
   const support=hits(rule[0],affected),opposition=hits(rule[1],affected);
   if(key!=='general'&&!support.length&&!opposition.length&&!(e.type==='dasha-transition'&&(a?.directSupporting.length||a?.directOpposing.length)))return[];
   return [{type:e.type,planet:e.planet,level:e.level,lord:e.lord,date:e.atLocal||e.atUtc,sign:e.toSign||e.sign,occupiedHouse:h,aspectedHouses:aspects(e.planet,h),supporting:support,opposing:opposition,natalPlanet:e.natalPlanet,antardasha:e.dasha.antardasha,mahadasha:e.dasha.mahadasha,pratyantardasha:e.dasha.pratyantardasha,antardashaDirectSupport:a?.directSupporting,antardashaDirectOpposition:a?.directOpposing}];
 }).sort((a,b)=>Number(b.supporting.some(h=>b.antardashaDirectSupport?.includes(h)))-Number(a.supporting.some(h=>a.antardashaDirectSupport?.includes(h)))).slice(0,45).sort((a,b)=>String(a.date).localeCompare(String(b.date)));
 return {event:key,primaryHouse:PRIMARY[key]||null,domain:rule[4],eventTheme:rule[5],supportingHouses:rule[0],opposingHouses:rule[1],karakas:rule[3],houseMeanings:Object.fromEntries(scope.map(h=>[h,AREAS[h]])),natal,divisional:divisional||null,dashaAsOf:periods.at||timeline?.startDate||transit?.date||transit?.targetUtc||null,dashaLevels:levels,directSupporting,directOpposing,missingDirectSupporting:rule[0].filter(h=>!directSupporting.includes(h)),outcome,transitAsOf:unavailable?null:timeline?.startDate||transit?.date||transit?.targetUtc||null,relevantTransits:candidates,timedEvents,sourceIds:src,sources:src.map(id=>({id,...SOURCES[id]})),method:'Parashari natal and Vimshottari evidence; project-supplied Nadi-inspired event formulas as a separate heuristic. Empty opposing set is unspecified. A match is relevance, not a probability or sufficient condition. No uncalculated dates or KP cusp claims.',transitStatus:unavailable?'unavailable':timeline?'timeline':positions?'snapshot':'not supplied'};
}
function sourceLinks(evidence){
 if(!evidence)return '';
 const ids=['houses','placements',...((evidence.dashaLevels||[]).length?['dashas','dashaLords']:['lords']),...(evidence.divisional?.placements?.length?['vargas']:[]),...((evidence.sourceIds||[]).includes('gochara')?['gochara']:[]),...((evidence.sourceIds||[]).includes('nadi')?['nadi']:[])];
 return '**Traditional references:**\n'+ids.map(id=>{const a=SOURCES[id];return '- ['+a.title+' — '+a.section+']('+a.url+')';}).join('\n');
}
function format(e,{spoken=false}={}){
 if(!e)return '';
 const h=list=>list.map(x=>x+' ('+AREAS[x]+')').join(', '), label=e.event.replace(/_/g,' ');
 const md=e.dashaLevels.find(l=>l.level==='mahadasha'),ad=e.dashaLevels.find(l=>l.level==='antardasha'),pd=e.dashaLevels.find(l=>l.level==='pratyantardasha');
 const directlySupport=e.directSupporting.length,directlyOppose=e.directOpposing.length;
 const sensitive=['childbirth','litigation','legal_success','financial_gains','wealth','financial_losses','debt','property_loan','business_losses','salary'].includes(e.event);
 let intro=e.event==='general'?(md?'Your '+md.lord+' Mahadasha emphasizes '+md.theme+' through '+h(unique([md.occupiedHouse,...md.ownedHouses]))+'.':'Your chart needs a dated Dasha calculation for a period forecast.'):sensitive?'For '+label+', I can interpret the traditional house themes, not determine the real-world outcome.':directlySupport&&directlyOppose?'The '+label+' picture is mixed: the active periods connect both supporting and obstructing houses. '+e.eventTheme.charAt(0).toUpperCase()+e.eventTheme.slice(1)+' is a possible reading, alongside delays or competing responsibilities.':directlySupport?'The active periods connect to your '+label+' houses. I would look for '+e.eventTheme+' during the linked period, particularly where a fresh transit reinforces that connection.':directlyOppose?'The active periods emphasize competing themes rather than directly supporting '+label+'.':'I do not see direct Dasha-lord activation of the supplied '+label+' combination in these periods; I would not identify a specific event window on this evidence alone.';
 const period=l=>l?l.lord+' '+({mahadasha:'Mahadasha',antardasha:'Antardasha',pratyantardasha:'Pratyantardasha'}[l.level])+' ('+[l.start,l.end].filter(Boolean).join(' to ')+') occupies house '+l.occupiedHouse+(l.ownedHouses.length?' and owns '+l.ownedHouses.join(', '):'')+(l.aspectedHouses.length?'; aspects '+l.aspectedHouses.join(', '):'')+(l.directSupporting.length?'; directly connects supporting house(s) '+l.directSupporting.join(', '):'')+(l.directOpposing.length?'; also connects opposing house(s) '+l.directOpposing.join(', '):'')+'.':'';
 const gap=e.event!=='general'&&e.missingDirectSupporting.length?'Direct Dasha-lord connections do not cover house(s) '+e.missingDirectSupporting.join(', ')+' of the selected event combination; aspects and other chart factors must be evaluated separately.':'';
 const natal=e.natal.filter(n=>n.ownedHouses.some(x=>e.supportingHouses.includes(x)));
 const n=e.natal.find(n=>n.ownedHouses.includes(e.primaryHouse))||natal[0],natalLine=n?'Natal '+n.planet+', lord of '+h(n.ownedHouses)+', occupies house '+n.occupiedHouse+' ('+AREAS[n.occupiedHouse]+')'+(n.dignity?', with '+n.dignity+' dignity':'')+(n.combust?' and combustion':'')+(n.retrograde?' and retrograde motion':'')+'.':'';
 const v=e.divisional?.placements?.find(p=>p.planet===n?.planet)||e.divisional?.placements?.[0];
 const divisional=v?'In '+e.divisional.key+', '+v.planet+' occupies house '+v.house+(v.sign?' in '+v.sign:'')+'.':'';
 const t=e.relevantTransits.find(x=>x.supporting.some(h=>e.directSupporting.includes(h)))||e.relevantTransits[0];
 const transitLine=t?'On '+String(e.transitAsOf||'the supplied date').slice(0,10)+', transiting '+t.planet+' '+(t.sign?'in '+t.sign+' ':'')+'occupies house '+t.occupiedHouse+' from your natal Lagna'+(t.aspectedHouses.length?' and aspects houses '+t.aspectedHouses.join(', '):'')+(t.supporting.length?'; it contacts event house(s) '+t.supporting.join(', '):'')+'.':e.transitStatus==='unavailable'?'The ephemeris was unavailable, so I cannot place a transit trigger.':'No relevant calculated transit trigger is present in the supplied evidence.';
 const window=e.timedEvents.find(x=>x.date&&x.planet&&x.supporting.some(h=>x.antardashaDirectSupport?.includes(h)));
 const timed=window&&!sensitive?'A calculated '+window.type.replace(/-/g,' ')+' on '+String(window.date).slice(0,10)+' links '+window.planet+' with house(s) '+window.supporting.join(', ')+' during '+window.antardasha.lord+' Antardasha; examine that window, rather than treating the event date as a promised outcome.':'';
 return [intro,natalLine,divisional,(e.dashaAsOf?'Period calculation as of '+String(e.dashaAsOf).slice(0,10)+': ':'')+[period(md),period(ad),period(pd)].filter(Boolean).join(' '),gap,transitLine,timed,spoken?'This uses Parashara’s Dasha and house-lord method'+(e.sourceIds.includes('gochara')?' and Mantreswara’s Phaladeepika transit approach':'')+'.':sourceLinks(e)].filter(Boolean).join(spoken?' ':'\n\n');
}
function referenceSources(topic){
 const q=String(topic||'');
 const ids=new Set();
 if(/dasha|period|vimshottari|bhukti|antara/i.test(q))['dashas','dashaLords','phalaDasha'].forEach(x=>ids.add(x));
 if(/transit|gochar|station/i.test(q))ids.add('gochara');
 if(/varga|divisional|navamsa|navamsha|dashamsha|D[0-9]/i.test(q))ids.add('vargas');
 if(/nadi|KP|four.step|event|combination/i.test(q))ids.add('nadi');
 if(/house|bhava|lord|planet|placement|aspect|lagna|rashi|karaka/i.test(q))['houses','lords','placements'].forEach(x=>ids.add(x));
 if(!ids.size)Object.keys(SOURCES).forEach(x=>ids.add(x));
 return [...ids].map(id=>({id,...SOURCES[id]}));
}
return {SOURCES,EVENTS,classify,activation,build,format,sourceLinks,referenceSources};
});
