const sharedPrediction=require('../../prediction-evidence');
const PLANETS=['Sun','Moon','Mercury','Venus','Mars','Jupiter','Saturn','Rahu','Ketu'];
const SIGNS=[
  ['Mesha','Aries'],['Vrishabha','Taurus'],['Mithuna','Gemini'],['Karka','Cancer'],
  ['Simha','Leo'],['Kanya','Virgo'],['Tula','Libra'],['Vrischika','Scorpio'],
  ['Dhanu','Sagittarius'],['Makara','Capricorn'],['Kumbha','Aquarius'],['Meena','Pisces']
];
const HOUSE_WORDS=['','first','second','third','fourth','fifth','sixth','seventh','eighth','ninth','tenth','eleventh','twelfth'];
const HOUSE_ORDINALS=['','1st','2nd','3rd','4th','5th','6th','7th','8th','9th','10th','11th','12th'];
const escapeRegex=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const SIGN_PATTERN=SIGNS.flat().sort((a,b)=>b.length-a.length).map(escapeRegex).join('|');
const HOUSE_PATTERN='(?:1(?:st)?|2(?:nd)?|3(?:rd)?|(?:4|5|6|7|8|9|10|11|12)(?:th)?|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth)';

function signIndex(value){
  if(Number.isInteger(value)&&value>=0&&value<=11)return value;
  const text=String(value||'').toLowerCase();
  return SIGNS.findIndex(aliases=>aliases.some(alias=>text.includes(alias.toLowerCase())));
}
function houseNumber(value){
  const text=String(value||'').toLowerCase();
  const number=Number.parseInt(text,10);
  if(Number.isInteger(number)&&number>=1&&number<=12)return number;
  return HOUSE_WORDS.indexOf(text);
}
function splitSentences(text){return String(text||'').match(/[^.!?\n]+(?:[.!?]+|$)/g)||[]}
function isTransitContext(sentence){return/\b(?:transit|transiting|gochar)\b/i.test(sentence)}
function isD9Context(sentence){return/\b(?:D9|Navamsa|Navamsha)\b/i.test(sentence)}
function sourceFor(payload,sentence){
  const transitQuestion=isTransitContext(payload.message)||(payload.requestedTransits?.timeline&&/\b20\d{2}\b/.test(String(payload.message||'')));
  if(isTransitContext(sentence)||(transitQuestion&&!/\b(?:birth chart|D1)\b/i.test(sentence))){
    const request=payload.requestedTransits||{};
    if(Array.isArray(request.timeline?.events))return{kind:'timeline',timeline:request.timeline};
    if(Array.isArray(request.snapshots)&&request.snapshots.length)return{kind:'transit',snapshots:request.snapshots,dates:request.dates||[]};
    const transit=payload.transit||request;
    return{kind:'transit',snapshots:transit?.placements?[transit]:[]};
  }
  if(/\b(?:from|counted from)\s+(?:the\s+)?(?:Moon|Chandra)(?:\s+Lagna)?\b/i.test(sentence))return{kind:'chart',chart:payload.chart?.referenceCharts?.Moon};
  if(/\b(?:from|counted from)\s+(?:the\s+)?(?:Sun|Surya)(?:\s+Lagna)?\b/i.test(sentence))return{kind:'chart',chart:payload.chart?.referenceCharts?.Sun};
  const division=/\bD(1[0-6]|[1-9])\b/i.exec(sentence)?.[1];
  if(division)return{kind:'chart',chart:division==='1'?payload.chart:payload.chart?.divisionalCharts?.[`D${division}`]};
  if(/\b(?:Navamsa|Navamsha)\b/i.test(sentence))return{kind:'chart',chart:payload.chart?.divisionalCharts?.D9};
  return{kind:'chart',chart:payload.chart};
}
function timelinePlacement(position){
  if(!position)return null;
  return{...position,natalLagnaHouse:position.houses?.fromNatalLagna??position.natalLagnaHouse,natalMoonHouse:position.houses?.fromNatalMoon??position.natalMoonHouse,natalSunHouse:position.houses?.fromNatalSun??position.natalSunHouse};
}
function timelinePositions(source,planet,sentence){
  const timeline=source.timeline,events=(timeline.events||[]).filter(event=>event.type==='sign-ingress'&&event.planet===planet),date=sentence.match(/\b20\d{2}-\d{2}-\d{2}\b/)?.[0],year=sentence.match(/\b20\d{2}\b/)?.[0];
  if(date){
    let position=timelinePlacement(timeline.startPositions?.[planet]);
    for(const event of events){if(String(event.atLocal||event.atUtc).slice(0,10)>date)break;position={sign:event.toSign,signIndex:event.toSignIndex,longitudeSpeed:event.direction==='retrograde'?-1:1,natalLagnaHouse:event.houses?.fromNatalLagna,natalMoonHouse:event.houses?.fromNatalMoon,natalSunHouse:event.houses?.fromNatalSun,aspectedNatalHouses:event.aspectedNatalHouses}}
    return position?[position]:[];
  }
  if(year){
    const inYear=events.filter(event=>String(event.atLocal||event.atUtc).startsWith(year)).map(event=>({sign:event.toSign,signIndex:event.toSignIndex,longitudeSpeed:event.direction==='retrograde'?-1:1,natalLagnaHouse:event.houses?.fromNatalLagna,natalMoonHouse:event.houses?.fromNatalMoon,natalSunHouse:event.houses?.fromNatalSun,aspectedNatalHouses:event.aspectedNatalHouses}));
    if(inYear.length)return inYear;
  }
  const initial=timelinePlacement(timeline.startPositions?.[planet]),final=timelinePlacement(timeline.endPositions?.[planet]),changes=events.map(event=>({sign:event.toSign,signIndex:event.toSignIndex,longitudeSpeed:event.direction==='retrograde'?-1:1,natalLagnaHouse:event.houses?.fromNatalLagna,natalMoonHouse:event.houses?.fromNatalMoon,natalSunHouse:event.houses?.fromNatalSun,aspectedNatalHouses:event.aspectedNatalHouses}));
  return[initial, ...changes, final].filter(Boolean);
}
function placementsFor(source,planet,sentence){
  if(source.kind==='chart')return source.chart?.placements?.[planet]?[source.chart.placements[planet]]:[];
  if(source.kind==='timeline')return timelinePositions(source,planet,sentence);
  const date=sentence.match(/\b20\d{2}-\d{2}-\d{2}\b/)?.[0];
  const snapshots=date&&source.dates.length?source.snapshots.filter((_,index)=>source.dates[index]===date):source.snapshots;
  return snapshots.map(snapshot=>snapshot.placements?.[planet]).filter(Boolean);
}
function timelineHasRetrogradeEvent(source,planet,sentence){
  if(source.kind!=='timeline')return false;
  const date=sentence.match(/\b20\d{2}-\d{2}-\d{2}\b/)?.[0],year=sentence.match(/\b20\d{2}\b/)?.[0];
  return(source.timeline.events||[]).some(event=>event.planet===planet&&['sign-ingress','nakshatra-ingress'].includes(event.type)&&event.direction==='retrograde'&&(!date||String(event.atLocal||event.atUtc).slice(0,10)===date)&&(!year||String(event.atLocal||event.atUtc).startsWith(year)));
}
function recordIssue(issues,issue){if(!issues.includes(issue))issues.push(issue)}
function claimIsNegated(text,index){return/\b(?:not|never|isn't|isnt|wasn't|was not|no longer)\s*$/i.test(text.slice(Math.max(0,index-24),index))}
function checkPlanetClaims(sentence,payload,issues){
  for(const planet of PLANETS){
    const mention=new RegExp(`\\b${planet}\\b`,'gi');let found;
    while((found=mention.exec(sentence))){
      const start=found.index+planet.length,tail=sentence.slice(start,start+110),source=sourceFor(payload,sentence),places=placementsFor(source,planet,sentence),hasPositionSource=places.length>0;
      const signClaim=new RegExp(`\\b(?:in|placed in|sits in|located in|transit(?:s|ing)?(?: through)?|moves? into|enters?)\\s+(?:the\\s+)?(${SIGN_PATTERN})\\b`,'i').exec(tail);
      if(signClaim){
        const claimed=signIndex(signClaim[1]),negative=claimIsNegated(tail,signClaim.index),wholePeriod=source.kind==='timeline'&&/\b(?:throughout|all (?:of )?(?:the )?year|entire year|whole year)\b/i.test(sentence),timelineEvents=wholePeriod?(source.timeline.events||[]).filter(event=>event.type==='sign-ingress'&&event.planet===planet):[],supported=wholePeriod?signIndex(source.timeline.startPositions?.[planet]?.signIndex)===claimed&&signIndex(source.timeline.endPositions?.[planet]?.signIndex)===claimed&&!timelineEvents.some(event=>event.toSignIndex!==claimed):hasPositionSource&&places.some(place=>signIndex(place.signIndex??place.sign)===claimed);
        if(negative?supported:!supported)recordIssue(issues,`${planet} sign claim does not match the supplied ${source.kind==='transit'?'transit':'chart'} calculation`);
      }
      const houseClaim=new RegExp(`\\b(?:in|through|occupies?|sits in|placed in|located in)\\s+(?:(?:the|your|its)\\s+)?(${HOUSE_PATTERN})\\s+house\\b|\\bhouse\\s+(${HOUSE_PATTERN})\\b`,'i').exec(tail);
      if(houseClaim){
        const claimed=houseNumber(houseClaim[1]||houseClaim[2]);
        const transitSource=source.kind==='transit'||source.kind==='timeline',field=transitSource&&/\b(?:from|counted from)\s+(?:the\s+)?(?:Moon|Chandra)\b/i.test(sentence)?'natalMoonHouse':transitSource&&/\b(?:from|counted from)\s+(?:the\s+)?(?:Sun|Surya)\b/i.test(sentence)?'natalSunHouse':transitSource?'natalLagnaHouse':'house';
        const supported=hasPositionSource&&places.some(place=>place[field]===claimed);
        if(claimIsNegated(tail,houseClaim.index)?supported:!supported)recordIssue(issues,`${planet} house claim does not match the supplied ${source.kind==='transit'?'transit':'chart'} calculation`);
      }
      const aspectHouseClaim=new RegExp(`\\b(?:aspect(?:s|ing|ed)?|casts?\\s+(?:its\\s+)?\\d+(?:st|nd|rd|th)?\\s+aspect(?:s)?(?:\\s+on)?)\\b[\\s\\S]{0,40}\\b(?:house\\s+)?(${HOUSE_PATTERN})\\s+house\\b`,'i').exec(sentence);
      if(aspectHouseClaim){
        const claimed=houseNumber(aspectHouseClaim[1]),reference=/\b(?:from|counted from)\s+(?:the\s+)?(?:Moon|Chandra)\b/i.test(sentence)?'natalMoonHouse':/\b(?:from|counted from)\s+(?:the\s+)?(?:Sun|Surya)\b/i.test(sentence)?'natalSunHouse':'natalLagnaHouse';
        let supported=false;
        if(source.kind==='chart')supported=Boolean(source.chart?.derived?.aspects?.some(aspect=>aspect.planet===planet&&aspect.toHouse===claimed));
        else if(source.kind==='transit')supported=Boolean(source.snapshots.some(snapshot=>snapshot.derived?.aspects?.some(aspect=>aspect.planet===planet&&aspect[reference]===claimed)));
        else if(source.kind==='timeline')supported=places.some(place=>place.aspectedNatalHouses?.[reference==='natalMoonHouse'?'fromNatalMoon':reference==='natalSunHouse'?'fromNatalSun':'fromNatalLagna']?.includes(claimed));
        if(!supported)recordIssue(issues,`${planet} aspect claim does not match the supplied Parashari aspect calculation`);
      }
      const degreeClaim=/\b(?:at|near|around)\s+(\d+(?:\.\d+)?)\s*(?:°|degrees?)(?=\s|[,.;]|$)/i.exec(tail);
      if(degreeClaim){
        const claimed=Number(degreeClaim[1]),longitudeClaim=/\blongitude\b/i.test(sentence),supported=places.some(place=>{
          const actual=longitudeClaim?place.longitude:Number.isFinite(place.degree)?place.degree:Number.isFinite(place.longitude)?place.longitude%30:null;
          return Number.isFinite(actual)&&Math.abs(actual-claimed)<=0.02;
        });
        if(!supported)recordIssue(issues,`${planet} degree claim is not supported by a supplied calculated longitude`);
      }
      const activeDashaClaim=/\b(?:current|currently|active|running|ongoing|now|present)\b/i.test(sentence),periodClaim=new RegExp(`\\b${planet}\\s+(Mahadasha|Antardasha|Pratyantardasha)\\b`,'i').exec(sentence);
      if(activeDashaClaim&&periodClaim){
        const level=periodClaim[1].toLowerCase(),dasha=source.kind==='timeline'?source.timeline.activeDashaAtStart:payload.chart?.dasha,expected=dasha?.[level]?.lord;
        if(expected!==planet)recordIssue(issues,`${planet} active ${periodClaim[1]} claim does not match the supplied Vimshottari periods`);
      }
      const dignityClaim=/\b(exalted|debilitated|debility|combust|retrograde)\b/i.exec(tail);
      if(dignityClaim){
        const term=dignityClaim[1].toLowerCase(),negative=claimIsNegated(tail,dignityClaim.index),details=source.kind==='chart'?source.chart?.derived?.planets?.[planet]:null;
        let actual;
        if(term==='exalted')actual=details?.dignity==='exalted';
        else if(term==='debilitated'||term==='debility')actual=details?.dignity==='debilitated';
        else if(term==='combust')actual=details?.combust;
        else actual=source.kind==='timeline'?places.some(place=>place.longitudeSpeed<0)||timelineHasRetrogradeEvent(source,planet,sentence):source.kind==='transit'?places.some(place=>place.longitudeSpeed<0):details?.retrograde;
        if(actual===undefined||(negative?actual===true:actual!==true))recordIssue(issues,`${planet} ${term} claim is not supported by backend-computed dignity or condition data`);
      }
      if(source.kind==='chart'){
        const lordClaim=new RegExp(`\\b(?:rules?|governs?)\\s+(?:the\\s+|your\\s+)?(${HOUSE_PATTERN})\\s+house\\b|\\b(?:is|serves as|acts as)\\s+(?:the\\s+)?(${HOUSE_PATTERN})\\s+house\\s+lord\\b|\\blord of\\s+(?:the\\s+|your\\s+)?(${HOUSE_PATTERN})\\s+house\\b`,'i').exec(tail);
        if(lordClaim){
          const claimed=houseNumber(lordClaim[1]||lordClaim[2]||lordClaim[3]),lordships=source.chart?.derived?.lordships?.[planet];
          if(!Array.isArray(lordships)||!lordships.includes(claimed))recordIssue(issues,`${planet} lordship claim does not match backend-computed lordships for the selected chart reference`);
        }
      }
    }
  }
  if(/\b(?:sign exchange|mutual exchange|exchange of signs|parivartana)\b/i.test(sentence)){
    const names=PLANETS.filter(planet=>new RegExp(`\\b${planet}\\b`,'i').test(sentence));
    if(names.length>=2&&!payload.chart?.derived?.exchanges?.some(exchange=>names.every(name=>exchange.planets.includes(name))))recordIssue(issues,'sign-exchange claim does not match backend-computed D1 exchanges');
  }
  const yogaClaim=/\b(Harsha|Sarala|Vimala|Viparita|Raja)\s+(?:Viparita\s+)?Raja\s+Yoga\b/i.exec(sentence);
  if(yogaClaim){
    const claimed=yogaClaim[0].replace(/\s+/g,' ').toLowerCase(),known=payload.chart?.derived?.yogas||[];
    if(!known.some(yoga=>yoga.name.toLowerCase()===claimed||yoga.name.toLowerCase().includes(claimed)))recordIssue(issues,'Yoga claim is not present in the backend-encoded D1 Yoga results');
  }
}
function requestedTransitFocus(payload){
  const plan=payload.requestedTransits||{},history=[...(payload.history||[]),{role:'user',content:payload.message}];
  const datedQuery=history.slice().reverse().find(turn=>turn?.role!=='assistant'&&/\b20\d{2}\b/.test(String(turn.content||'')));
  const fromQuery=PLANETS.filter(planet=>new RegExp(`\\b${planet}\\b`,'i').test(String(datedQuery?.content||'')));
  const fromPlan=(plan.focusPlanets||[]).filter(planet=>PLANETS.includes(planet));
  const selected=fromQuery.length?fromQuery:fromPlan;
  return selected.length?selected.slice(0,2):['Saturn','Jupiter'];
}
function transitEventTypes(payload){
  return payload.requestedTransits?.timeline?.includeNakshatra
    ?['sign-ingress','nakshatra-ingress','station','natal-conjunction']
    :['sign-ingress','station','natal-conjunction'];
}
function transitEvents(payload,planet){
  const request=payload.requestedTransits||{};
  if(Array.isArray(request.timeline?.events))return request.timeline.events.filter(event=>event.planet===planet&&transitEventTypes(payload).includes(event.type)).map(event=>({date:String(event.atLocal||event.atUtc||'').slice(0,10),type:event.type,sign:event.toSign||event.sign,fromSign:event.fromSign,nakshatra:event.toNakshatra,fromNakshatra:event.fromNakshatra,direction:event.direction,state:event.state,house:event.houses?.fromNatalLagna,natalPlanet:event.natalPlanet}));
  const snapshots=request.snapshots||[];
  let priorSign=-1;const events=[];
  snapshots.forEach((snapshot,index)=>{
    const placement=snapshot.placements?.[planet],currentSign=signIndex(placement?.signIndex??placement?.sign);
    if(currentSign<0||currentSign===priorSign)return;
    const date=request.dates?.[index]||String(snapshot.targetUtc||'').slice(0,10);
    events.push({date,sign:placement.sign,house:placement.natalLagnaHouse,speed:placement.longitudeSpeed});
    priorSign=currentSign;
  });
  return events;
}
function hasSamplingDate(answer,date){
  if(!date)return false;
  if(String(answer).includes(date))return true;
  const parsed=new Date(`${date}T00:00:00Z`);
  return[String(answer).includes(parsed.toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'})),String(answer).includes(parsed.toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}))].some(Boolean);
}
function verifyTransitCoverage(answer,payload,issues){
  if(!/\b(?:transit|gochar|current|today|right now|timing|20\d{2}|ingress|station|retrograde|nakshatra|lunar mansion)\b/i.test(String(payload.message||'')))return;
  const request=payload.requestedTransits||{};
  if(request.status==='unavailable'){
    if(!/\b(?:unavailable|could not|cannot|can't|unable to)\b/i.test(answer))recordIssue(issues,'answer omits the unavailable verified-transit calculation');
    return;
  }
  if(Array.isArray(request.timeline?.events)){
    const planets=requestedTransitFocus(payload),events=request.timeline.events.filter(event=>planets.includes(event.planet)&&transitEventTypes(payload).includes(event.type));
    const cited=events.filter(event=>hasSamplingDate(answer,String(event.atLocal||event.atUtc||'').slice(0,10))&&new RegExp(`\\b${event.planet}\\b`,'i').test(answer));
    if(cited.length||!events.length)events.length=0;
    for(const event of events){
      const details=event.type==='sign-ingress'?shortSign(event.toSign):event.type==='nakshatra-ingress'?event.toNakshatra:event.type==='station'?event.state:event.natalPlanet;
      if(!hasSamplingDate(answer,String(event.atLocal||event.atUtc||'').slice(0,10))||!new RegExp(`\\b${event.planet}\\b`,'i').test(answer)||!new RegExp(`\\b${escapeRegex(details||'') }\\b`,'i').test(answer))recordIssue(issues,`${event.planet} exact transit event on ${String(event.atLocal||event.atUtc||'').slice(0,10)} is missing or misstated`);
    }
    return;
  }
  const snapshots=request.snapshots||[];
  if(snapshots.length>1){
    for(const planet of requestedTransitFocus(payload)){
      const events=transitEvents(payload,planet);if(!events.length)continue;
      for(const event of events)if(!hasSamplingDate(answer,event.date)||!new RegExp(`\\b${planet}\\b`,'i').test(answer)||!new RegExp(`\\b(?:${SIGN_PATTERN})\\b`,'i').test(answer))recordIssue(issues,`${planet} sampled transit sequence is incomplete or omits a calculated sign-change sample`);
    }
    return;
  }
  const snapshot=snapshots[0]||payload.transit;
  if(!snapshot?.placements)return;
  const candidates=requestedTransitFocus(payload),hasVerifiedMention=candidates.some(planet=>{
    const sign=snapshot.placements[planet]?.sign;
    return sign&&new RegExp(`\\b${planet}\\b[\\s\\S]{0,100}\\b(?:in|transit(?:s|ing)?(?: through)?)\\s+(?:the\\s+)?(?:${SIGN_PATTERN})\\b`,'i').test(answer)&&new RegExp(`\\b${planet}\\b[\\s\\S]{0,100}\\b(?:in|transit(?:s|ing)?(?: through)?)\\s+(?:the\\s+)?${escapeRegex(sign.split('(').pop().replace(')','').trim())}\\b`,'i').test(answer);
  });
  if(!hasVerifiedMention)recordIssue(issues,'answer omits a position from the supplied verified transit snapshot');
}
function verifyAnswer(answer,payload){
  const issues=[];
  for(const sentence of splitSentences(answer))checkPlanetClaims(sentence,payload,issues);
  verifyTransitCoverage(answer,payload,issues);
  return issues;
}
function shortSign(sign){const match=String(sign||'').match(/\(([^)]+)\)/);return match?match[1]:String(sign||'')}
function sampleDateLabel(date){const parsed=new Date(`${date}T00:00:00Z`);return Number.isNaN(parsed.getTime())?date:parsed.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})}
function verifiedTransitSummary(payload){
  const request=payload.requestedTransits||{};
  if(request.status==='unavailable')return"I couldn't pull up the current planetary positions just now, so I won't guess at dates or signs.";
  if(Array.isArray(request.timeline?.events)){
    const timeline=request.timeline,planets=requestedTransitFocus(payload).filter(name=>timeline.focusPlanets?.includes(name)).slice(0,3),lines=planets.map(planet=>{
      const initial=timeline.startPositions?.[planet],events=(timeline.events||[]).filter(event=>event.planet===planet&&transitEventTypes(payload).includes(event.type));
      const start=initial?`${shortSign(initial.sign)} at the start`:'initial sign unavailable';
      const entries=events.map(event=>`${sampleDateLabel(String(event.atLocal||event.atUtc||'').slice(0,10))} ${event.type==='sign-ingress'?`${event.direction} ingress ${shortSign(event.toSign)} (${event.fromSign} to ${event.toSign})`:event.type==='nakshatra-ingress'?`${event.direction} Nakshatra ingress ${event.fromNakshatra} to ${event.toNakshatra}`:event.type==='station'?`${event.state} station in ${shortSign(event.sign)}`:`conjunction with natal ${event.natalPlanet} in ${shortSign(event.sign)}`}${Number.isInteger(event.houses?.fromNatalLagna)?`, ${HOUSE_ORDINALS[event.houses.fromNatalLagna]} from natal Lagna`:''}`);
      return`${planet}: ${start}${entries.length?`; ${entries.join('; ')}`:''}`;
    }).filter(Boolean);
    if(lines.length)return`The Swiss Ephemeris sidereal timeline for ${timeline.startDate} through ${timeline.endDate} is ${lines.join('. ')}. Event times are refined by the calculation engine; house references are from natal Lagna unless stated otherwise. The active Dasha at the period start is ${timeline.activeDashaAtStart?.mahadasha?.lord||'unavailable'}.`;
  }
  if(request.snapshots?.length>1){
    const planets=requestedTransitFocus(payload).filter(name=>request.snapshots.some(snapshot=>snapshot.placements?.[name])).slice(0,2);
    const timelines=planets.map(planet=>{const events=transitEvents(payload,planet);return events.length?`${planet}: ${events.map(event=>`${sampleDateLabel(event.date)} ${shortSign(event.sign)}${Number.isInteger(event.house)?` (${HOUSE_ORDINALS[event.house]} from natal Lagna)`:''}${Number.isFinite(event.speed)?event.speed<0?' retrograde sample':' direct sample':''}`).join('; ')}`:''}).filter(Boolean);
    if(timelines.length)return`The verified ${request.sampling||'sampled'} timeline for ${request.label||'the requested period'} is: ${timelines.join('. ')}. These are sample dates, not exact sign-ingress or station times; weekly sampling cannot rule out every intervening event.`;
  }
  const snapshot=request.snapshots?.[0]||payload.transit||request;
  const planets=requestedTransitFocus(payload).filter(name=>snapshot.placements?.[name]).slice(0,2);
  if(planets.length)return`Looking at the sky around ${String(snapshot.targetUtc||'the requested time').slice(0,10)}: ${planets.map(name=>{const p=snapshot.placements[name];return`${name} is moving through ${shortSign(p.sign)}${Number.isInteger(p.natalLagnaHouse)?`, which is house ${p.natalLagnaHouse} counted from your Lagna (rising sign)`:''}`}).join('; ')}.`;
  return"I don't have transit positions for that period yet, so I can't give you a timeline.";
}
function verifiedChartSummary(payload,issues){
  const chart=payload.chart;if(!chart?.placements)return"I don't have your calculated chart in front of me yet, so I'd rather not guess at placements.";
  const mentioned=PLANETS.filter(planet=>new RegExp(`\\b${planet}\\b`,'i').test(`${payload.message||''} ${issues.join(' ')}`));
  const planets=(mentioned.length?mentioned:['Mercury','Jupiter']).slice(0,3),facts=[];
  const DIGNITY={debilitated:'a sign where it struggles to express itself fully',exalted:'a sign where it is at its strongest','own sign':'its own sign, where it feels at home',moolatrikona:'a sign where it works especially well'};
  for(const name of planets){
    const p=chart.placements[name];if(!p)continue;
    const details=chart.derived?.planets?.[name],lordships=chart.derived?.lordships?.[name];
    let line=`${name} is in ${shortSign(p.sign)}${Number.isInteger(p.house)?` in house ${p.house}`:''}`;
    const dignity=details?.dignity&&DIGNITY[details.dignity];
    if(dignity)line+=`, ${dignity} (${details.dignity})`;
    if(details?.retrograde)line+=`, and it is retrograde, so its results tend to come slowly and from the inside out`;
    if(Array.isArray(lordships)&&lordships.length)line+=`. It also rules houses ${lordships.join(' and ')}, so it carries those themes in your life`;
    facts.push(line+'.');
    const cancellation=chart.derived?.cancellations?.find(item=>item.planet===name);
    if(cancellation){const reasons=cancellation.conditions.join('; ');facts.push(`There are some softening factors for ${name}${reasons?`: ${reasons}`:''}. They ease the weakness without erasing it or guaranteeing an outcome.`)}
    const exchange=chart.derived?.exchanges?.find(item=>item.planets.includes(name));
    if(exchange)facts.push(`${exchange.planets.join(' and ')} also exchange signs, which ties their themes closely together.`);
    const d9=chart.divisionalCharts?.D9?.placements?.[name],d9Dignity=chart.divisionalCharts?.D9?.derived?.planets?.[name]?.dignity;
    if(d9)facts.push(`In the Navamsha (D9), the chart that shows deeper strength and relationships, ${name} is in ${shortSign(d9.sign)}${Number.isInteger(d9.house)?`, house ${d9.house}`:''}${d9Dignity&&d9Dignity!=='neutral'&&d9Dignity!=='not-applicable'?`, and ${d9Dignity} there`:''}.`);
  }
  return facts.length?facts.join(' '):"Your chart doesn't carry the placements I'd need to answer that precisely, so I'd rather not guess.";
}
const SIGN_TRAITS={Aries:'direct, energetic and quick to act',Taurus:'steady, sensual and security-minded',Gemini:'curious, talkative and adaptable',Cancer:'protective, emotional and home-oriented',Leo:'warm, proud and natural at leading',Virgo:'analytical, practical and detail-focused',Libra:'balanced, diplomatic and relationship-minded',Scorpio:'intense, private and transformative',Sagittarius:'optimistic, freedom-loving and philosophical',Capricorn:'disciplined, ambitious and patient',Aquarius:'independent, unconventional and idea-driven',Pisces:'imaginative, empathetic and intuitive'};
const DIGNITY_TEXT={exalted:'exalted, so it works at its strongest',debilitated:'debilitated, so results come through effort',moolatrikona:'in a very comfortable sign',own:'in its own sign, so it feels at home'};
function overviewIntent(message){return/\b(?:tell (?:me )?(?:something |more )?about (?:the )?(?:native|me|myself)|about the native|overview|describe (?:me|myself|the native)|personality|who am i|summary of (?:my )?(?:chart|kundli)|chart (?:reading|summary)|my (?:kundli|chart)\b|basics|general reading|full reading|complete reading|in lay\w*|describ\w* (?:of )?(?:me|myself)|description of (?:me|myself)|tell me (?:abt|about) (?:me|myself)|abt (?:me|myself))/i.test(String(message||''))}
function transitBullets(payload){
  const request=payload.requestedTransits||{},snapshot=request.snapshots?.[0]||payload.transit||request,placements=snapshot?.placements;
  if(!placements)return null;
  const date=String(snapshot.targetUtc||'').slice(0,10),names=['Saturn','Jupiter','Rahu','Ketu','Mars'].filter(name=>placements[name]);
  if(!names.length)return null;
  return{date,lines:names.map(name=>{const p=placements[name];return`- **${name}** is in ${shortSign(p.sign)}${Number.isInteger(p.natalLagnaHouse)?`, which is your ${HOUSE_ORDINALS[p.natalLagnaHouse]} house counted from the Lagna`:''}${Number.isFinite(p.longitudeSpeed)&&p.longitudeSpeed<0?' (moving retrograde)':''}`})};
}
function buildOverview(payload){
  const chart=payload.chart;if(!chart?.placements||!chart.ascendant)return null;
  const asc=shortSign(chart.ascendant.sign),sun=chart.placements.Sun,moon=chart.placements.Moon;
  const lines=[];
  lines.push('**Your chart at a glance**');
  lines.push(`- **Lagna (rising sign):** ${chart.ascendant.sign}${chart.ascendant.degree!==undefined?` at ${chart.ascendant.degree}°`:''} — how you come across and approach life`);
  if(sun)lines.push(`- **Sun:** ${sun.sign}${Number.isInteger(sun.house)?`, house ${sun.house}`:''} — your core self and sense of purpose`);
  if(moon||chart.moonSign)lines.push(`- **Moon:** ${chart.moonSign||moon.sign}${chart.nakshatra?.name?`, ${chart.nakshatra.name} pada ${chart.nakshatra.pada}`:''}${Number.isInteger(moon?.house)?`, house ${moon.house}`:''} — your emotional nature`);
  const md=chart.mahadasha||chart.dasha?.mahadasha,ad=chart.dasha?.antardasha;
  if(md?.lord)lines.push(`- **Current Mahadasha:** ${md.lord} (${md.start} to ${md.end})${ad?.lord?`, with ${ad.lord} Antardasha`:''}`);
  const notable=[];
  for(const name of PLANETS){
    const p=chart.placements[name],d=chart.derived?.planets?.[name];if(!p)continue;
    const flags=[];
    if(d?.exaltationSignIndex!==undefined&&d?.dignity&&DIGNITY_TEXT[d.dignity])flags.push(DIGNITY_TEXT[d.dignity]);
    else if(d?.dignity&&DIGNITY_TEXT[d.dignity])flags.push(DIGNITY_TEXT[d.dignity]);
    if(d?.retrograde&&name!=='Rahu'&&name!=='Ketu')flags.push('retrograde, so it works more inwardly and slowly');
    if(d?.combust)flags.push('close to the Sun (combust), which can dim its expression');
    if(flags.length)notable.push(`- **${name}** in ${shortSign(p.sign)}${Number.isInteger(p.house)?` (house ${p.house})`:''}: ${flags.join('; ')}`);
  }
  for(const ex of (chart.derived?.exchanges||[]).slice(0,2))notable.push(`- **${ex.planets.join(' and ')}** exchange signs, which ties their themes closely together`);
  for(const y of (chart.derived?.yogas||[]).slice(0,2))notable.push(`- **${y.name}** — formed by ${y.formingPlanet||'the chart'}${y.sourceHouse&&y.placementHouse?` (house ${y.sourceHouse} lord in house ${y.placementHouse})`:''}. A yoga is a potential; whether it delivers depends on the periods running`);
  if(notable.length){lines.push('','**Notable placements**',...notable.slice(0,6))}
  const sentence=[];
  const asTrait=SIGN_TRAITS[asc];if(asTrait)sentence.push(`With ${asc} rising, you tend to come across as ${asTrait}.`);
  const sunSign=sun?shortSign(sun.sign):'',moonSign=shortSign(chart.moonSign||moon?.sign);
  if(SIGN_TRAITS[sunSign])sentence.push(`Your ${sunSign} Sun adds a core that is ${SIGN_TRAITS[sunSign]}.`);
  if(SIGN_TRAITS[moonSign])sentence.push(`And ${/^[AEIOU]/.test(moonSign)?'an':'a'} ${moonSign} Moon means that emotionally you are ${SIGN_TRAITS[moonSign]}.`);
  if(sentence.length)lines.push('','**What this suggests**',sentence.join(' '));
  const transit=transitBullets(payload);
  if(transit)lines.push('',`**Transits right now${transit.date?` (${transit.date})`:''}**`,...transit.lines);
  lines.push('','Which of these areas would you like to examine in more depth?');
  return lines.join('\n');
}

const HOUSE_AREA={1:'you, your health and how you come across',2:'money, family and speech',3:'effort, courage and short travel',4:'home, mother and peace of mind',5:'romance, children, education and creativity',6:'work pressure, debts, health and rivals',7:'marriage, partnerships and close relationships',8:'sudden change, hidden matters and shared money',9:'luck, mentors, higher learning and long journeys',10:'career, status and public life',11:'gains, income and friendships',12:'expenses, sleep, foreign links and letting go'};
const PLANET_ROLE={Sun:'confidence and authority',Moon:'mind and emotions',Mars:'drive and conflict',Mercury:'thinking, business and communication',Jupiter:'growth, luck and wisdom',Venus:'love, comfort and money',Saturn:'discipline, delay and long-term results',Rahu:'ambition, restlessness and sudden pushes',Ketu:'detachment and letting go'};
const DASHA_MEANING={Sun:'a phase about identity, recognition and dealing with authority',Moon:'an emotional, family-focused phase',Mars:'an energetic phase of action, courage and some friction',Mercury:'a phase of learning, communication, business and decisions',Jupiter:'a growth phase of luck, guidance and expansion',Venus:'a phase of relationships, comfort and money',Saturn:'a slow phase of hard work, responsibility and delayed rewards',Rahu:'an ambitious, unpredictable phase of big desires and sudden changes',Ketu:'a phase of detachment, spiritual pull and cutting what no longer fits'};
const GOOD_HOUSES={Jupiter:[1,2,5,7,9,11],Saturn:[3,6,11],Rahu:[3,6,10,11],Ketu:[3,6,11]};
function houseMeaning(planet,house){
  const area=HOUSE_AREA[house];if(!area)return `${planet} (${PLANET_ROLE[planet]||'this planet'}) is active`;
  const good=(GOOD_HOUSES[planet]||[]).includes(house);
  const tone=planet==='Jupiter'?(good?'support and growth':'slower, mixed support'):planet==='Saturn'?(good?'steady, rewarding effort':'pressure, delays and tests'):(good?'a helpful push':'restlessness or pressure');
  return `${tone} around ${area}`;
}
function timelineYearText(payload){const m=String(payload.message||'').match(/\b(20\d{2})\b/);return m?m[1]:''}
function halfFilter(message){
  const t=String(message||'').toLowerCase();
  if(/\b(?:2nd|second|2st|last|latter)\s+half\b|\bh2\b|july|jul-dec/.test(t))return 2;
  if(/\b(?:1st|first)\s+half\b|\bh1\b|jan(?:uary)?[-–\s]+jun/.test(t))return 1;
  return 0;
}
function buildTimelineAnswer(payload){
  const timeline=payload.requestedTransits?.timeline;if(!Array.isArray(timeline?.events))return null;
  const msg=String(payload.message||'');
  const area=/\b(?:marriage|married|partner\w*|relationship\w*|spouse|love|wedding|shaadi)\b/i.test(msg)?'relationships':/\b(?:career|job|work|promotion|business|profession)\b/i.test(msg)?'career':/\b(?:money|finance|financial|wealth|income|loan|debt)\b/i.test(msg)?'money':'general';
  const focusHouses={relationships:[7,5,1,2],career:[10,6,11,2],money:[2,11,8,5],general:[]}[area];
  const half=halfFilter(msg);
  const evs=timeline.events.filter(e=>['sign-ingress','station','natal-conjunction','dasha-transition'].includes(e.type)&&(e.type==='dasha-transition'?(e.level==='Mahadasha'||e.level==='Antardasha'):['Jupiter','Saturn','Rahu','Ketu'].includes(e.planet)));
  const dated=evs.map(e=>({e,date:String(e.atLocal||e.atUtc||'').slice(0,10)})).filter(x=>x.date).sort((a,b)=>a.date.localeCompare(b.date)).filter(x=>!half||((Number(x.date.slice(5,7))<=6)===(half===1)));
  const rows=[],seen=new Set();
  for(const {e,date} of dated){
    const h=e.houses?.fromNatalLagna;let what,mean;
    if(e.type==='dasha-transition'){what=`${e.level} changes to ${e.lord}`;mean=`${e.level==='Mahadasha'?'A new life chapter':'A new sub-phase'}: ${DASHA_MEANING[e.lord]||'a new phase'}`}
    else if(e.type==='sign-ingress'){what=`${e.planet} enters ${shortSign(e.toSign)}${e.direction==='retrograde'?' (moving backwards)':''}`;mean=Number.isInteger(h)?`${HOUSE_ORDINALS[h]} house: ${houseMeaning(e.planet,h)}`:`${e.planet}'s ${PLANET_ROLE[e.planet]} shift focus`}
    else if(e.type==='station'){what=`${e.planet} turns ${e.state} in ${shortSign(e.sign)}`;mean=e.state==='retrograde'?`${e.planet}'s themes (${PLANET_ROLE[e.planet]}) slow down and ask for a review`:`${e.planet}'s themes (${PLANET_ROLE[e.planet]}) pick up speed again`}
    else{what=`${e.planet} meets your natal ${e.natalPlanet}`;mean=`${e.planet}'s ${PLANET_ROLE[e.planet]} directly press on your ${e.natalPlanet} (${PLANET_ROLE[e.natalPlanet]||'its area'})`}
    const key=what+date;if(seen.has(key))continue;seen.add(key);
    rows.push({date,what,mean,h,planet:e.planet,type:e.type});
  }
  const nice=rows.slice(0,10);
  const fav=rows.filter(r=>r.type==='sign-ingress'&&Number.isInteger(r.h)&&(GOOD_HOUSES[r.planet]||[]).includes(r.h)),hard=rows.filter(r=>r.type==='sign-ingress'&&Number.isInteger(r.h)&&!(GOOD_HOUSES[r.planet]||[]).includes(r.h)&&['Saturn','Rahu','Ketu'].includes(r.planet));
  const act=timeline.activeDashaAtStart,maha=act?.mahadasha?.lord,antar=act?.antardasha?.lord;
  const lines=[];
  const year=timelineYearText(payload);
  const period=half?`${half===1?'the first':'the second'} half of ${year||'the period'}`:(year||'this period');
  const goodJ=rows.filter(r=>r.planet==='Jupiter'&&r.type==='sign-ingress'&&(GOOD_HOUSES.Jupiter||[]).includes(r.h));
  const jupAspect=focusHouses.length?dated.map(x=>x.e).find(e=>e.planet==='Jupiter'&&e.type==='sign-ingress'&&(e.aspectedNatalHouses?.fromNatalLagna||[]).some(x=>focusHouses.slice(0,1).includes(x))):null;
  const verdict=fav.length&&hard.length?`Mixed. Support arrives from ${sampleDateLabel(fav[0].date)}, but there is pressure from ${sampleDateLabel(hard[0].date)}.`:fav.length?`Mostly supportive, starting ${sampleDateLabel(fav[0].date)}.`:hard.length?`Needs patience: pressure from ${sampleDateLabel(hard[0].date)}, no strong support inside this window.`:`No major shift inside this window; the running dasha sets the tone.`;
  lines.push(`**Short answer**`,`${verdict} Here is what changes in ${period}, in plain words.`);
  if(maha)lines.push('',`**Dasha at the start of ${year||'the period'}** (changes are in the table)`,`- **${maha}${antar?`–${antar}`:''} period**: ${DASHA_MEANING[maha]||'your current life chapter'}${antar&&antar!==maha?`; the ${antar} sub-phase adds ${PLANET_ROLE[antar]||'its own flavour'}`:''}.`);
  if(nice.length){
    lines.push('','**Key dates and what they mean for you**','','| Date | What happens | What it means for you |','|---|---|---|');
    for(const r of nice)lines.push(`| ${sampleDateLabel(r.date)} | ${r.what} | ${r.mean} |`);
  }
  const focusNote=focusHouses.length?focusHouses.map(x=>`${HOUSE_ORDINALS[x]} house (${HOUSE_AREA[x]})`).slice(0,2).join(' and '):'';
  const insight=[];
  if(fav.length)insight.push(`- **More supportive**: from ${sampleDateLabel(fav[0].date)}, ${fav[0].planet} in your ${HOUSE_ORDINALS[fav[0].h]} house, ${houseMeaning(fav[0].planet,fav[0].h)}.`);
  if(hard.length)insight.push(`- **Needs patience**: from ${sampleDateLabel(hard[0].date)}, ${hard[0].planet} in your ${HOUSE_ORDINALS[hard[0].h]} house, ${houseMeaning(hard[0].planet,hard[0].h)}.`);
  if(jupAspect)insight.push(`- **Jupiter's glance**: in ${shortSign(jupAspect.toSign)} (from ${sampleDateLabel(String(jupAspect.atLocal||jupAspect.atUtc).slice(0,10))}) Jupiter also looks at your ${HOUSE_ORDINALS[focusHouses[0]]} house (${HOUSE_AREA[focusHouses[0]]}), a protective, helpful influence.`);
  if(focusNote)insight.push(`- **For ${area==='general'?'you':area}**, watch your ${focusNote}: results show up when a supportive transit meets a matching dasha.`);
  if(insight.length)lines.push('','**What to expect**',...insight);
  lines.push('','**What to do**',`- Use the supportive dates for decisions, and keep the tougher dates for preparation, not big commitments.`,`- Tell me which area matters most (${area==='general'?'career, relationships, money, health':area}) and I will go deeper.`);
  lines.push('','For event-specific timing, the relevant Dasha lord and natal house must reinforce the transit.');
  return lines.join('\n');
}
function buildVerifiedAnswer(payload,issues){
  const chart=payload.chart;
  const evidence=payload.predictionEvidence||sharedPrediction.build({chart,message:payload.message,domain:payload.conversation?.activeDomain,history:payload.history,transit:payload.transit,timeline:payload.requestedTransits?.timeline,unavailable:payload.requestedTransits?.status==='unavailable'});
  if(evidence&&evidence.event!=='general')return sharedPrediction.format(evidence,{spoken:payload.conversation?.channel==='voice'});
  if(/\b(?:20\d{2}|predict\w*|half|year|period|timeline|forecast|future|best (?:period|time)|when)\b/i.test(payload.message||'')){if(!payload.requestedTransits?.timeline?.includeNakshatra&&!PLANETS.some(pl=>new RegExp(`\\b${pl}\\b`,'i').test(payload.message||''))){const t=buildTimelineAnswer(payload);if(t)return evidence?t+'\n\n'+sharedPrediction.sourceLinks(evidence):t}}
  if(overviewIntent(payload.message)&&!/\b(?:career|job|marriage|married|relationship)\b/i.test(payload.message||'')){const overview=buildOverview(payload);if(overview)return evidence?overview+'\n\n'+sharedPrediction.sourceLinks(evidence):overview}
  const careerQuestion=/\b(?:career|job|work|profession|promotion|occupation|employment|business|stuck)\b/i.test(`${payload.message||''}`);
  if(careerQuestion&&chart?.placements){
    const mercury=chart.placements.Mercury,saturn=chart.placements.Saturn,jupiter=chart.placements.Jupiter;
    const merDetails=chart.derived?.planets?.Mercury,satDetails=chart.derived?.planets?.Saturn;
    const d10Saturn=chart.divisionalCharts?.D10?.placements?.Saturn;
    const mahadasha=chart.dasha?.mahadasha?.lord||chart.mahadasha?.lord;
    const mahadashaEnd=chart.dasha?.mahadasha?.end;
    const parts=[];
    if(mercury)parts.push(`Mercury${mahadasha==='Mercury'&&mahadashaEnd?` period ends ${mahadashaEnd}`:''}, is in ${shortSign(mercury.sign)} in house ${mercury.house}${merDetails?.dignity==='debilitated'?' and debilitated, so results here are earned through effort rather than handed over':''}`);
    if(saturn)parts.push(`Saturn, the planet of long-term effort, is in ${shortSign(saturn.sign)} in house ${saturn.house}${satDetails?.retrograde?' and retrograde, which can make progress feel slow while it quietly builds':''}`);
    if(d10Saturn)parts.push(`In the career-specific chart (D10), Saturn sits in ${shortSign(d10Saturn.sign)} in house ${d10Saturn.house}`);
    if(jupiter)parts.push(`Jupiter is in ${shortSign(jupiter.sign)} in house ${jupiter.house}, which supports growth through skills and good guidance`);
    const grounding=parts.length?`${parts.join('. ')}.`:"I don't have enough career placements in your chart yet to say more than that.";
    return`Honestly, this reads less like a closed door and more like a slow-build stretch. ${grounding} In practice, that points to steady skill-building and clear communication rather than a sudden leap. Pick one role or project, make your results easy to see, and ask for direct feedback on what to grow into next. What feels most stuck right now — the role itself, or the pace?`;
  }
  const marriageQuestion=/\b(?:marriage|married|partner|spouse|relationship|wedding|shaadi|delay)\b/i.test(`${payload.message||''}`);
  if(marriageQuestion&&chart?.placements){
    const seventhLords=Object.entries(chart.derived?.lordships||{}).filter(([,houses])=>houses.includes(7)).map(([planet])=>planet);
    const seventh=chart.placements?.[seventhLords[0]];
    const seventhDetails=seventhLords[0]?chart.derived?.planets?.[seventhLords[0]]:null;
    const d9SpouseEvidence=chart.divisionalCharts?.D9?.placements?.[seventhLords[0]];
    const d9Saturn=chart.divisionalCharts?.D9?.placements?.Saturn;
    const parts=[];
    if(seventhLords.length&&seventh)parts.push(`the lord of your 7th house (the house of partnership) is ${seventhLords.join(' and ')}, which sits in ${shortSign(seventh.sign)} in house ${seventh.house}${seventhDetails?.dignity==='debilitated'?' and is debilitated, a placement that asks for patience and clarity in commitments':''}`);
    if(d9SpouseEvidence)parts.push(`In the Navamsha (D9), the chart that reflects marriage more deeply, ${seventhLords[0]} sits in ${shortSign(d9SpouseEvidence.sign)} in house ${d9SpouseEvidence.house}`);
    if(d9Saturn)parts.push(`D9 Saturn is in ${shortSign(d9Saturn.sign)} in house ${d9Saturn.house}`);
    const grounding=parts.length?`${parts.join('. ')}.`:"I don't have enough marriage-related placements in your chart yet to say more.";
    const formattedGrounding=grounding.charAt(0).toUpperCase()+grounding.slice(1);
    return`A delay like this doesn't mean marriage is off the table — it more often points to a phase that needs clearer commitments and realistic timing. ${formattedGrounding} I can't responsibly give you a date from a chart snapshot alone; that would need a proper look at your Dasha timeline. What's been holding things up most — a specific proposal, family decisions, finances, or uncertainty between you and the other person?`;
  }
  if(evidence)return sharedPrediction.format(evidence,{spoken:payload.conversation?.channel==='voice'});
  const facts=verifiedChartSummary(payload,issues),transit=verifiedTransitSummary(payload);
  return`Let me stay close to what your chart actually shows here. ${facts} ${transit} If you tell me which part matters most to you, I'll go deeper on that.`;
}

// Keep the astrologer's own answer, dropping only the sentences whose planet claims do not match the calculation.
function pruneAnswer(answer,payload){
  const paragraphs=String(answer||'').split(/\n{2,}/),out=[];let kept=0,dropped=0,total=0,keptChars=0;
  for(const para of paragraphs){
    const sentences=splitSentences(para),good=[];
    for(const sentence of sentences){total+=sentence.length;const local=[];checkPlanetClaims(sentence,payload,local);if(local.length)dropped++;else{good.push(sentence.trim());kept++;keptChars+=sentence.length}}
    if(good.length)out.push(good.join(' '));
  }
  return{text:out.join('\n\n'),kept,dropped,ratio:total?keptChars/total:0};
}
module.exports={verifyAnswer,buildVerifiedAnswer,pruneAnswer};
