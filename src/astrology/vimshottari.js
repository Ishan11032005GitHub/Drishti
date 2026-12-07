const {DASHA_ORDER,DASHA_YEARS}=require('./constants');
const YEAR_MS=365.2425*86400000;
const iso=date=>date.toISOString().slice(0,10);
function subperiods(parentLord,start,end){const duration=end-start,index=DASHA_ORDER.indexOf(parentLord);let elapsed=0;return Array.from({length:9},(_,i)=>{const lord=DASHA_ORDER[(index+i)%9],periodStart=new Date(start.getTime()+duration*elapsed);elapsed+=DASHA_YEARS[lord]/120;return{lord,start:periodStart,end:new Date(start.getTime()+duration*elapsed)}})}
function activePeriod(periods,at){return periods.find(p=>at>=p.start&&at<p.end)||periods.at(-1)}
function calculateVimshottari(moonLongitude,birthDate,at=new Date()){const segment=360/27,nakIndex=Math.floor(moonLongitude/segment),birthLord=DASHA_ORDER[nakIndex%9],progress=(moonLongitude%segment)/segment;let cursor=new Date(birthDate.getTime()-progress*DASHA_YEARS[birthLord]*YEAR_MS),startIndex=DASHA_ORDER.indexOf(birthLord),maha;
  for(let i=0;i<27;i++){const lord=DASHA_ORDER[(startIndex+i)%9],end=new Date(cursor.getTime()+DASHA_YEARS[lord]*YEAR_MS);if(at>=cursor&&at<end){maha={lord,start:new Date(cursor),end};break}cursor=end}
  if(!maha)throw new Error('Unable to resolve Vimshottari Mahadasha for requested date');const antar=activePeriod(subperiods(maha.lord,maha.start,maha.end),at),pratyantar=activePeriod(subperiods(antar.lord,antar.start,antar.end),at);const serial=p=>({lord:p.lord,start:iso(p.start),end:iso(p.end)});return{at:iso(at),birthNakshatraLord:birthLord,mahadasha:serial(maha),antardasha:serial(antar),pratyantardasha:serial(pratyantar)}}
function calculateVimshottariTimeline(moonLongitude,birthDate,startUtcMs,endUtcMs){
  const activeAtStart=startUtcMs>=birthDate.getTime()?calculateVimshottari(moonLongitude,birthDate,new Date(startUtcMs)):null;
  const segment=360/27,nakIndex=Math.floor(moonLongitude/segment),birthLord=DASHA_ORDER[nakIndex%9],progress=(moonLongitude%segment)/segment;
  let cursor=new Date(birthDate.getTime()-progress*DASHA_YEARS[birthLord]*YEAR_MS),startIndex=DASHA_ORDER.indexOf(birthLord);
  const transitions=[];
  for(let i=0;i<27;i++){
    const lord=DASHA_ORDER[(startIndex+i)%9],end=new Date(cursor.getTime()+DASHA_YEARS[lord]*YEAR_MS),maha={lord,start:new Date(cursor),end};
    if(maha.start.getTime()>=birthDate.getTime()&&maha.start.getTime()>=startUtcMs&&maha.start.getTime()<endUtcMs)transitions.push({level:'Mahadasha',lord,at:maha.start});
    for(const antar of subperiods(lord,maha.start,maha.end)){
      if(antar.start.getTime()>=birthDate.getTime()&&antar.start.getTime()>=startUtcMs&&antar.start.getTime()<endUtcMs)transitions.push({level:'Antardasha',lord:antar.lord,mahadasha:lord,at:antar.start});
      for(const pratyantar of subperiods(antar.lord,antar.start,antar.end)){
        if(pratyantar.start.getTime()>=birthDate.getTime()&&pratyantar.start.getTime()>=startUtcMs&&pratyantar.start.getTime()<endUtcMs)transitions.push({level:'Pratyantardasha',lord:pratyantar.lord,mahadasha:lord,antardasha:antar.lord,at:pratyantar.start});
      }
    }
    cursor=end;
    if(cursor.getTime()>=endUtcMs)break;
  }
  return{activeAtStart,transitions:transitions.sort((a,b)=>a.at-b.at||a.level.localeCompare(b.level))};
}
module.exports={calculateVimshottari,calculateVimshottariTimeline,subperiods};
