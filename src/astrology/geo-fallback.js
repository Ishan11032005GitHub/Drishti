'use strict';
// Second worldwide geocoder (OpenStreetMap via Photon, then Nominatim) used when the primary search fails or finds nothing.
const UA='Drishti-Astrology/1.0 (https://github.com/Ishan11032005GitHub/Drishti)';
function label(parts){return parts.filter((p,i,a)=>p&&a.indexOf(p)===i).join(', ')}
async function photon(query,fetchImpl){
  const url=new URL('https://photon.komoot.io/api/');url.searchParams.set('q',query);url.searchParams.set('limit','8');url.searchParams.set('lang','en');
  const response=await fetchImpl(url,{signal:AbortSignal.timeout(9000),headers:{'User-Agent':UA}});
  if(!response.ok)throw new Error('photon '+response.status);
  const data=await response.json();
  return(data.features||[]).map(f=>{const p=f.properties||{},[lon,lat]=f.geometry?.coordinates||[];return{label:label([p.name,p.state||p.county,p.country]),latitude:Number(lat),longitude:Number(lon),countryCode:String(p.countrycode||'').toUpperCase()}});
}
async function nominatim(query,fetchImpl){
  const url=new URL('https://nominatim.openstreetmap.org/search');url.searchParams.set('q',query);url.searchParams.set('format','jsonv2');url.searchParams.set('addressdetails','1');url.searchParams.set('limit','8');url.searchParams.set('accept-language','en');
  const response=await fetchImpl(url,{signal:AbortSignal.timeout(9000),headers:{'User-Agent':UA}});
  if(!response.ok)throw new Error('nominatim '+response.status);
  return(await response.json()).map(i=>{const a=i.address||{};return{label:label([i.name||a.city||a.town||a.village,a.state,a.country]),latitude:Number(i.lat),longitude:Number(i.lon),countryCode:String(a.country_code||'').toUpperCase()}});
}
async function zoneFor(item,fetchImpl){
  if(item.countryCode==='IN')return'Asia/Kolkata';
  try{const r=await fetchImpl(`https://api.open-meteo.com/v1/forecast?latitude=${item.latitude}&longitude=${item.longitude}&current=temperature_2m&timezone=auto`,{signal:AbortSignal.timeout(6000)});if(r.ok){const d=await r.json();if(d.timezone)return d.timezone}}catch{}
  return'';
}
async function fallbackSearch(query,fetchImpl=fetch){
  for(const provider of[photon,nominatim]){
    try{
      const seen=new Set(),list=(await provider(query,fetchImpl)).filter(i=>i.label&&Number.isFinite(i.latitude)&&Number.isFinite(i.longitude)&&!seen.has(i.label)&&seen.add(i.label));
      if(list.length){const top=list.slice(0,6);for(const item of top.slice(0,3))item.timeZone=await zoneFor(item,fetchImpl);return top.map(i=>({timeZone:'',...i}))}
    }catch{}
  }
  return[];
}
module.exports={fallbackSearch};
