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
function searchOffline(query,limit=8){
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
