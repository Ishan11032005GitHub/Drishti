'use strict';
// Offline worldwide city search (GeoNames-derived, ~135k places) with timezone lookup from coordinates.
let index=null,tzLookup=null,regionNames=null;
function norm(s){return String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim()}
function load(){
  if(index)return index;
  const cities=require('all-the-cities');
  index=cities.map(c=>({key:norm(c.name),name:c.name,country:c.country,pop:c.population||0,lat:c.loc.coordinates[1],lon:c.loc.coordinates[0]})).filter(c=>c.key);
  try{tzLookup=require('tz-lookup')}catch{}
  try{regionNames=new Intl.DisplayNames(['en'],{type:'region'})}catch{}
  return index;
}
function countryName(code){try{return regionNames?.of(code)||code}catch{return code}}
function zone(lat,lon){try{return tzLookup?tzLookup(lat,lon):''}catch{return ''}}
function searchOfflineCore(query,limit=8){
  const q=norm(query);if(q.length<3)return[];
  const list=load(),exact=[],prefix=[];
  for(const c of list){if(c.key===q)exact.push(c);else if(c.key.startsWith(q))prefix.push(c)}
  const rank=(a,b)=>((b.country==='IN')-(a.country==='IN'))||b.pop-a.pop;
  const picked=[...exact.sort(rank),...prefix.sort(rank)],seen=new Set(),out=[];
  for(const c of picked){
    const label=`${c.name}, ${countryName(c.country)}`,id=`${label}|${c.lat.toFixed(1)}|${c.lon.toFixed(1)}`;
    if(seen.has(id))continue;seen.add(id);
    const dup=out.filter(o=>o.label.startsWith(label)).length;
    out.push({label:dup?`${label} (${dup+1})`:label,latitude:c.lat,longitude:c.lon,timeZone:zone(c.lat,c.lon),countryCode:c.country});
    if(out.length>=limit)break;
  }
  return out;
}
module.exports={searchOffline,norm};

// Renamed / alternate Indian city names that GeoNames lists under the old name.
const ALIASES={ayodhya:'faizabad',prayagraj:'allahabad',gurugram:'gurgaon',bengaluru:'bangalore',mysuru:'mysore',mangaluru:'mangalore',belagavi:'belgaum',kalaburagi:'gulbarga',shivamogga:'shimoga',tumakuru:'tumkur',ballari:'bellary',vijayapura:'bijapur',hubballi:'hubli',vadodara:'baroda',kochi:'cochin',thiruvananthapuram:'trivandrum',puducherry:'pondicherry',varanasi:'benares',kolkata:'calcutta',chennai:'madras',mumbai:'bombay',pune:'poona',kanpur:'cawnpore',ujjain:'ujain',bhubaneswar:'bhubaneshwar',jalandhar:'jullundur',sambhal:'sambhal',ambedkarnagar:'akbarpur',pratapgarh:'partabgarh'};
const SPECIAL={ayodhya:{label:'Ayodhya, India',latitude:26.7922,longitude:82.1998,timeZone:'Asia/Kolkata',countryCode:'IN'}};
function searchOffline(query,limit=8){
  const raw=String(query||''),q=norm(raw);
  if(q.length<3)return[];
  const tries=[raw];
  const first=raw.split(',')[0].trim();
  if(first&&first!==raw)tries.push(first);
  const words=norm(first||raw).split(' ');
  if(words.length>1){tries.push(words[0]);tries.push(words.slice(0,2).join(' '))}
  for(const t of tries){
    const key=norm(t);
    if(key.length<3)continue;
    const found=searchOfflineCore(t,limit);
    if(SPECIAL[key])return[SPECIAL[key],...found].slice(0,limit);
    if(ALIASES[key]){
      const nice=t.trim().replace(/\b\w/g,m=>m.toUpperCase()),alt=searchOfflineCore(ALIASES[key],limit).filter(c=>c.countryCode==='IN').map(c=>({...c,label:`${nice}, India`}));
      if(alt.length)return[...alt,...found.filter(c=>c.countryCode!=='IN'||!alt.some(a=>Math.abs(a.latitude-c.latitude)<.3&&Math.abs(a.longitude-c.longitude)<.3))].slice(0,limit)
    }
    if(found.length)return found;
  }
  return[];
}
