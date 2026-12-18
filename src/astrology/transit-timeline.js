const {SIGNS,NAKSHATRAS}=require('./constants');
const {calculateVimshottari,calculateVimshottariTimeline}=require('./vimshottari');

const PLANET_ORDER=['Sun','Moon','Mercury','Venus','Mars','Jupiter','Saturn','Rahu','Ketu'];
const norm=value=>((value%360)+360)%360;
const signedDifference=(from,to)=>((to-from+540)%360)-180;
const aspectOffsets=planet=>planet==='Mars'?[4,7,8]:planet==='Jupiter'?[5,7,9]:planet==='Saturn'?[3,7,10]:[7];
const houseFrom=(sign,reference)=>Number.isInteger(reference)?((sign-reference+12)%12)+1:null;

function parseLocalDate(value,label){
  if(typeof value!=='string'||! /^\d{4}-\d{2}-\d{2}$/.test(value))throw new Error(`${label} must use YYYY-MM-DD`);
  const parsed=new Date(`${value}T00:00:00.000Z`);
  if(Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==value)throw new Error(`${label} must be a real calendar date`);
  return parsed;
}

function localOffsetLabel(offset){
  const minutes=Math.round(Math.abs(offset)*60),hours=String(Math.floor(minutes/60)).padStart(2,'0'),remainder=String(minutes%60).padStart(2,'0');
  return`${offset<0?'-':'+'}${hours}:${remainder}`;
}

function localDateTime(atUtc,offset){
  const adjusted=new Date(atUtc.getTime()+offset*3600000);
  return`${adjusted.toISOString().slice(0,19)}${localOffsetLabel(offset)}`;
}

function julianDay(swe,at){
  const date=new Date(at),hour=date.getUTCHours()+date.getUTCMinutes()/60+date.getUTCSeconds()/3600+date.getUTCMilliseconds()/3600000;
  return swe.julday(date.getUTCFullYear(),date.getUTCMonth()+1,date.getUTCDate(),hour);
}

function readPosition(swe,SE,planetId,atUtcMs){
  const descriptor=typeof planetId==='number'?{id:planetId}:planetId;
  const flags=SE.FLG.SWIEPH|SE.FLG.NONUT|SE.FLG.TRUEPOS|SE.FLG.SIDEREAL|SE.FLG.SPEED;
  const result=swe.calcUt(julianDay(swe,new Date(atUtcMs)),descriptor.id,flags);
  return{longitude:norm(result.longitude+(descriptor.opposite?180:0)),speed:result.longitudeSpeed};
}

function bisectCrossing(swe,SE,planetId,startMs,endMs,startLongitude,targetLongitude,direction){
  let low=startMs,high=endMs;
  for(let i=0;i<60&&high-low>1000;i++){
    const middle=(low+high)/2,position=readPosition(swe,SE,planetId,middle),unwrapped=startLongitude+signedDifference(startLongitude,position.longitude);
    if(direction>0?unwrapped<targetLongitude:unwrapped>targetLongitude)low=middle;
    else high=middle;
  }
  return new Date((low+high)/2);
}

function bisectStation(swe,SE,planetId,startMs,endMs,startsDirect){
  let low=startMs,high=endMs;
  for(let i=0;i<60&&high-low>1000;i++){
    const middle=(low+high)/2,speed=readPosition(swe,SE,planetId,middle).speed;
    if((speed>0)===startsDirect)low=middle;
    else high=middle;
  }
  return new Date((low+high)/2);
}

function addDasha(event,moonLongitude,birthDate){
  if(!Number.isFinite(moonLongitude)||!birthDate||Number.isNaN(birthDate.getTime())||new Date(event.atUtc)<birthDate)return event;
  return{...event,dasha:calculateVimshottari(moonLongitude,birthDate,new Date(event.atUtc))};
}

function transitContext(signIndex,planet,natalReferenceSigns,natalPlacements){
  const aspectHouseOffsets=aspectOffsets(planet),aspectedNatalPlanets=Object.keys(natalPlacements||{}).filter(name=>{
    const target=natalPlacements[name]?.signIndex;
    if(!Number.isInteger(target))return false;
    const targetHouse=((target-signIndex+12)%12)+1;
    return aspectHouseOffsets.includes(targetHouse);
  });
  const aspectedSignIndexes=aspectHouseOffsets.map(offset=>(signIndex+offset-1)%12),aspectedNatalHouses={
    fromNatalLagna:aspectedSignIndexes.map(sign=>houseFrom(sign,natalReferenceSigns.lagnaSignIndex)).filter(Number.isInteger),
    fromNatalMoon:aspectedSignIndexes.map(sign=>houseFrom(sign,natalReferenceSigns.moonSignIndex)).filter(Number.isInteger),
    fromNatalSun:aspectedSignIndexes.map(sign=>houseFrom(sign,natalReferenceSigns.sunSignIndex)).filter(Number.isInteger)
  };
  return{
    houses:{
      fromNatalLagna:houseFrom(signIndex,natalReferenceSigns.lagnaSignIndex),
      fromNatalMoon:houseFrom(signIndex,natalReferenceSigns.moonSignIndex),
      fromNatalSun:houseFrom(signIndex,natalReferenceSigns.sunSignIndex)
    },
    aspectedNatalPlanets,
    aspectedNatalHouses
  };
}

function findTransitTimeline({swe,SE,planetIds,startDate,endDate,utcOffset=5.5,focusPlanets=[],includeNakshatra=false,natalReferenceSigns={},natalPlacements={},natalMoonLongitude,birthDate}){
  if(!Number.isFinite(utcOffset)||utcOffset<-12||utcOffset>14)throw new Error('utcOffset must be between -12 and +14');
  for(const[name,value]of Object.entries(natalReferenceSigns))if(!['lagnaSignIndex','moonSignIndex','sunSignIndex'].includes(name)||!Number.isInteger(value)||value<0||value>11)throw new Error(`${name} must be an integer from 0 to 11`);
  if(typeof includeNakshatra!=='boolean')throw new Error('includeNakshatra must be a boolean');
  const localStart=parseLocalDate(startDate,'startDate'),localEnd=parseLocalDate(endDate,'endDate');
  if(localStart>localEnd)throw new Error('startDate must be on or before endDate');
  const rangeDays=(localEnd-localStart)/86400000+1;
  if(rangeDays>366*5)throw new Error('Transit timeline range cannot exceed five years');
  const startUtcMs=localStart.getTime()-utcOffset*3600000,endUtcMs=localEnd.getTime()+86400000-utcOffset*3600000;
  if(!Array.isArray(focusPlanets))throw new Error('focusPlanets must be an array of supported planet names');
  const selected=[...new Set((focusPlanets.length?focusPlanets:['Jupiter','Saturn','Rahu','Ketu']).filter(name=>PLANET_ORDER.includes(name)))];
  if(!selected.length)throw new Error('At least one supported transit planet is required');
  const birth=new Date(birthDate),events=[];
  const positionAt=(planet,atUtcMs)=>{
    const position=readPosition(swe,SE,planetIds[planet],atUtcMs),signIndex=Math.floor(position.longitude/30);
    return{planet,longitude:+position.longitude.toFixed(6),longitudeSpeed:+position.speed.toFixed(6),sign:SIGNS[signIndex],signIndex,...transitContext(signIndex,planet,natalReferenceSigns,natalPlacements)};
  };
  const startPositions=Object.fromEntries(selected.map(planet=>[planet,positionAt(planet,startUtcMs)]));
  const endPositions=Object.fromEntries(selected.map(planet=>[planet,positionAt(planet,endUtcMs-1000)]));
  let activeDashaAtStart=null;
  if(Number.isFinite(natalMoonLongitude)&&!Number.isNaN(birth.getTime())){
    const dasha=calculateVimshottariTimeline(natalMoonLongitude,birth,startUtcMs,endUtcMs);
    activeDashaAtStart=dasha.activeAtStart;
    for(const transition of dasha.transitions)events.push(addDasha({
      type:'dasha-transition',
      level:transition.level,
      lord:transition.lord,
      atUtc:transition.at.toISOString(),
      atLocal:localDateTime(transition.at,utcOffset)
    },natalMoonLongitude,birth));
  }
  for(const name of selected){
    const planetId=planetIds[name],numericId=typeof planetId==='number'?planetId:planetId?.id;
    if(!Number.isInteger(numericId))throw new Error(`Swiss Ephemeris planet identifier unavailable for ${name}`);
    const stepMs=name==='Moon'?6*3600000:24*3600000;
    let previousAt=startUtcMs-stepMs,previous=readPosition(swe,SE,planetId,previousAt);
    for(let currentAt=previousAt+stepMs;currentAt<=endUtcMs;currentAt+=stepMs){
      const current=readPosition(swe,SE,planetId,currentAt),delta=signedDifference(previous.longitude,current.longitude),unwrapped=current.longitude===previous.longitude?previous.longitude:previous.longitude+delta,direction=delta>=0?1:-1;
      let boundary=direction>0?(Math.floor(previous.longitude/30)+1)*30:Math.floor(previous.longitude/30)*30;
      while(direction>0?boundary<=unwrapped+1e-8:boundary>=unwrapped-1e-8){
        const alreadyAtStart=Math.abs(boundary-previous.longitude)<1e-8;
        if(!alreadyAtStart&&((direction>0&&boundary>previous.longitude)||(direction<0&&boundary<previous.longitude))){
          const at=bisectCrossing(swe,SE,planetId,previousAt,currentAt,previous.longitude,boundary,direction);
          if(at.getTime()>=startUtcMs&&at.getTime()<endUtcMs){
            const fromSignIndex=Math.floor(norm(boundary-direction*1e-7)/30),toSignIndex=Math.floor(norm(boundary+direction*1e-7)/30),context=transitContext(toSignIndex,name,natalReferenceSigns,natalPlacements);
            events.push(addDasha({type:'sign-ingress',planet:name,fromSign:SIGNS[fromSignIndex],toSign:SIGNS[toSignIndex],fromSignIndex,toSignIndex,direction:direction>0?'direct':'retrograde',atUtc:at.toISOString(),atLocal:localDateTime(at,utcOffset),...context},natalMoonLongitude,birth));
          }
        }
        boundary+=direction*30;
      }
      if(includeNakshatra){
        const nakshatraSpan=360/NAKSHATRAS.length;
        let nakshatraBoundary=direction>0?(Math.floor(previous.longitude/nakshatraSpan)+1)*nakshatraSpan:Math.floor(previous.longitude/nakshatraSpan)*nakshatraSpan;
        while(direction>0?nakshatraBoundary<=unwrapped+1e-8:nakshatraBoundary>=unwrapped-1e-8){
          const alreadyAtStart=Math.abs(nakshatraBoundary-previous.longitude)<1e-8;
          if(!alreadyAtStart&&((direction>0&&nakshatraBoundary>previous.longitude)||(direction<0&&nakshatraBoundary<previous.longitude))){
            const at=bisectCrossing(swe,SE,planetId,previousAt,currentAt,previous.longitude,nakshatraBoundary,direction);
            if(at.getTime()>=startUtcMs&&at.getTime()<endUtcMs){
              const fromNakshatraIndex=Math.floor(norm(nakshatraBoundary-direction*1e-7)/nakshatraSpan),toNakshatraIndex=Math.floor(norm(nakshatraBoundary+direction*1e-7)/nakshatraSpan),toLongitude=norm(nakshatraBoundary+direction*1e-7),signIndex=Math.floor(toLongitude/30),context=transitContext(signIndex,name,natalReferenceSigns,natalPlacements);
              events.push(addDasha({type:'nakshatra-ingress',planet:name,fromNakshatra:NAKSHATRAS[fromNakshatraIndex],toNakshatra:NAKSHATRAS[toNakshatraIndex],fromNakshatraIndex,toNakshatraIndex,direction:direction>0?'direct':'retrograde',atUtc:at.toISOString(),atLocal:localDateTime(at,utcOffset),...context},natalMoonLongitude,birth));
            }
          }
          nakshatraBoundary+=direction*nakshatraSpan;
        }
      }
      if(!['Sun','Moon','Rahu','Ketu'].includes(name)&&previous.speed!==0&&current.speed!==0&&Math.sign(previous.speed)!==Math.sign(current.speed)){
        const startsDirect=previous.speed>0,at=bisectStation(swe,SE,planetId,previousAt,currentAt,startsDirect);
        if(at.getTime()>=startUtcMs&&at.getTime()<endUtcMs){
          const signIndex=Math.floor(readPosition(swe,SE,planetId,at.getTime()).longitude/30),context=transitContext(signIndex,name,natalReferenceSigns,natalPlacements);
          events.push(addDasha({type:'station',planet:name,state:startsDirect?'retrograde':'direct',sign:SIGNS[signIndex],signIndex,atUtc:at.toISOString(),atLocal:localDateTime(at,utcOffset),...context},natalMoonLongitude,birth));
        }
      }
      for(const[natalPlanet,natal]of Object.entries(natalPlacements||{})){
        if(!Number.isFinite(natal?.longitude))continue;
        const target=norm(natal.longitude),min=Math.min(previous.longitude,unwrapped),max=Math.max(previous.longitude,unwrapped);
        for(let turn=Math.floor((min-target)/360)-1;turn<=Math.ceil((max-target)/360)+1;turn++){
          const contactLongitude=target+turn*360;
          if(contactLongitude<=min+1e-8||contactLongitude>max+1e-8)continue;
          const at=bisectCrossing(swe,SE,planetId,previousAt,currentAt,previous.longitude,contactLongitude,direction);
          if(at.getTime()<startUtcMs||at.getTime()>=endUtcMs)continue;
          const signIndex=Math.floor(target/30),context=transitContext(signIndex,name,natalReferenceSigns,natalPlacements);
          events.push(addDasha({type:'natal-conjunction',planet:name,natalPlanet,longitude:+target.toFixed(6),sign:SIGNS[signIndex],signIndex,atUtc:at.toISOString(),atLocal:localDateTime(at,utcOffset),...context},natalMoonLongitude,birth));
        }
      }
      previousAt=currentAt;
      previous=current;
    }
  }
  const deduplicated=new Map();
  for(const event of events){
    const key=event.type==='sign-ingress'?`${event.type}:${event.planet}:${event.toSignIndex}:${event.atUtc.slice(0,16)}`:event.type==='nakshatra-ingress'?`${event.type}:${event.planet}:${event.toNakshatraIndex}:${event.atUtc.slice(0,16)}`:event.type==='station'?`${event.type}:${event.planet}:${event.state}:${event.atUtc.slice(0,16)}`:event.type==='natal-conjunction'?`${event.type}:${event.planet}:${event.natalPlanet}:${event.atUtc.slice(0,16)}`:`${event.type}:${event.level}:${event.atUtc.slice(0,16)}`;
    if(!deduplicated.has(key))deduplicated.set(key,event);
  }
  return{
    type:'sidereal-transit-timeline',
    startDate,
    endDate,
    timezoneOffset:localOffsetLabel(utcOffset),
    sampling:'Swiss Ephemeris positions sampled every 6 hours for Moon and daily for other requested planets; crossings and stations refined by bisection to approximately 1 second.',
    includeNakshatra,
    focusPlanets:selected,
    startPositions,
    endPositions,
    activeDashaAtStart,
    events:[...deduplicated.values()].sort((a,b)=>a.atUtc.localeCompare(b.atUtc)||a.type.localeCompare(b.type))
  };
}

module.exports={findTransitTimeline,PLANET_ORDER};
