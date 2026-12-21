(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.DrishtiBirth=factory()})(typeof self!=='undefined'?self:this,function(){
'use strict';
const MONTHS={january:1,jan:1,february:2,feb:2,march:3,mar:3,april:4,apr:4,may:5,june:6,jun:6,july:7,jul:7,august:8,aug:8,september:9,sept:9,sep:9,october:10,oct:10,november:11,nov:11,december:12,dec:12};
const MONTH_RE='(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)';
const pad=n=>String(n).padStart(2,'0');
function validDate(y,m,d){if(y<1800||y>2100||m<1||m>12||d<1||d>31)return false;const dt=new Date(Date.UTC(y,m-1,d));return dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===d}
function findDate(text){
  let m,y,mo,d;
  if((m=/\b(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})\b/.exec(text))){y=+m[1];mo=+m[2];d=+m[3];if(validDate(y,mo,d))return{iso:`${y}-${pad(mo)}-${pad(d)}`,start:m.index,end:m.index+m[0].length}}
  if((m=new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of)?[\\s\\-\\/.,]*${MONTH_RE}\\b\\.?[\\s\\-\\/.,]*(\\d{4})\\b`,'i').exec(text))){d=+m[1];mo=MONTHS[m[2].toLowerCase()];y=+m[3];if(validDate(y,mo,d))return{iso:`${y}-${pad(mo)}-${pad(d)}`,start:m.index,end:m.index+m[0].length}}
  if((m=new RegExp(`\\b${MONTH_RE}\\b\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`,'i').exec(text))){mo=MONTHS[m[1].toLowerCase()];d=+m[2];y=+m[3];if(validDate(y,mo,d))return{iso:`${y}-${pad(mo)}-${pad(d)}`,start:m.index,end:m.index+m[0].length}}
  if((m=/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})\b/.exec(text))){let a=+m[1],b=+m[2];y=+m[3];if(b>12&&a<=12){mo=a;d=b}else{d=a;mo=b}if(validDate(y,mo,d))return{iso:`${y}-${pad(mo)}-${pad(d)}`,start:m.index,end:m.index+m[0].length}}
  return null;
}
function applyPeriod(h,period,context){
  if(period){const p=period.replace(/\./g,'').toLowerCase();if(p==='pm'&&h<12)h+=12;if(p==='am'&&h===12)h=0;return h}
  if(/\b(afternoon|evening|night|tonight)\b/i.test(context)&&h>=1&&h<12)return h+12;
  if(/\bmorning\b/i.test(context)&&h===12)return 0;
  return h;
}
function findTime(text){
  let m;
  if((m=/\b(\d{1,2})(?::(\d{2}))?\s*(?:o'?clock\s*)?(?:in\s+the\s+|at\s+)?(morning|afternoon|evening|night)\b/i.exec(text))){const mi=+(m[2]||0);let h=+m[1];const part=m[3].toLowerCase();if(h<=12&&mi<60){if(part==='morning'&&h===12)h=0;else if(part!=='morning'&&h<12)h+=12;if(part==='night'&&h===12)h=0;return{hhmm:`${pad(h)}:${pad(mi)}`,start:m.index,end:m.index+m[0].length}}}
  if((m=/\b(?:12\s*)?(noon|midday)\b/i.exec(text)))return{hhmm:'12:00',start:m.index,end:m.index+m[0].length};
  if((m=/\bmidnight\b/i.exec(text)))return{hhmm:'00:00',start:m.index,end:m.index+m[0].length};
  if((m=/\b(\d{1,2})\s*:\s*(\d{2})(?:\s*:\s*\d{2})?\s*(a\.?\s?m\.?|p\.?\s?m\.?)?(?![\d])/i.exec(text))){const mi=+m[2];let h=applyPeriod(+m[1],m[3]&&m[3].replace(/\s/g,''),text);if(h<24&&mi<60)return{hhmm:`${pad(h)}:${pad(mi)}`,start:m.index,end:m.index+m[0].length}}
  if((m=/\b(\d{1,2})\s*\.\s*(\d{2})\s*(a\.?\s?m\.?|p\.?\s?m\.?)(?![\w])/i.exec(text))){const mi=+m[2];let h=applyPeriod(+m[1],m[3].replace(/\s/g,''),text);if(h<24&&mi<60)return{hhmm:`${pad(h)}:${pad(mi)}`,start:m.index,end:m.index+m[0].length}}
  if((m=/\b(\d{1,2})\s*(a\.?\s?m\.?|p\.?\s?m\.?)(?![\w])/i.exec(text))){let h=applyPeriod(+m[1],m[2].replace(/\s/g,''),text);if(h<24)return{hhmm:`${pad(h)}:00`,start:m.index,end:m.index+m[0].length}}
  if((m=/\b(\d{1,2})\s*(?:o'?clock)\b/i.exec(text))){let h=applyPeriod(+m[1],'',text);if(h<24)return{hhmm:`${pad(h)}:00`,start:m.index,end:m.index+m[0].length}}
  return null;
}
const FILLER=/\b(?:banao|banaiye|bana|ko|mein|hua|hui|mera|meri|janam|janm|career|job|marriage|shaadi|shadi|health|love|money|business|finance|education|my|i|was|am|is|are|the|a|an|of|on|at|in|around|about|approximately|approx|exactly|time|date|birth|born|dob|tob|pob|details|detail|kundli|kundali|chart|horoscope|generate|make|create|calculate|prepare|show|please|pls|for|me|name|place|city|location|and|it|here|are|these|hi|hello|hey|namaste|from|were|day|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|am|pm)\b/gi;
const NOT_NAME=/\b(?:mera|meri|mere|janam|janm|kundli|born|birth|dob|date|time|place|name|hi|hello|hey|namaste|please|kundli|kundali|chart|horoscope|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|am|pm|on|at|in)\b/i;
const FILLER_WORD=/^(?:my|i|was|the|a|an|of|is|are|for|me|and)$/i;
function cleanPlace(value){
  let p=String(value||'').replace(/\s+/g,' ').trim();
  p=p.replace(/\s+(?:on|at|dob|date|time|tob|and|my|please|pls|kindly|thanks|thank|give|tell|show|can|could|would|what|whats|how|why|when|need|want|let|read|reading|analy[sz]e|explain|predict|check|do|also|then|so|now|overall|full|complete)\b.*$/i,'');
  p=p.replace(/^(?:(?:is|in|at)\s+|[=:\-–]\s*)/i,'').replace(/[\s.,;:!?'"-]+$/,'').replace(/^[\s.,;:'"-]+/,'');
  if(!p||p.length<2||p.length>80||/\d{3,}/.test(p)||/\?/.test(p))return '';
  if(p.split(' ').length>7)return '';
  return p;
}
function parse(text,options={}){
  const raw=String(text||'');const out={};let work=raw;
  const coords=(()=>{const re=/(-?\d{1,2}\.\d+)\s*°?\s*[NS]?\s*[,;]\s*(-?\d{1,3}\.\d+)\s*°?\s*[EW]?/g;let m;while((m=re.exec(raw)))if(Math.abs(+m[1])<=90&&Math.abs(+m[2])<=180)return m;return null})();
  const date=findDate(raw);if(date){out.dob=date.iso;work=work.slice(0,date.start)+' '.repeat(date.end-date.start)+work.slice(date.end)}
  if(coords&&/\./.test(coords[0])&&Math.abs(+coords[1])<=90&&Math.abs(+coords[2])<=180){out.latitude=+coords[1];out.longitude=+coords[2];work=work.replace(coords[0],' ')}
  const time=findTime(work);if(time){out.time=time.hhmm;work=work.slice(0,time.start)+' '.repeat(time.end-time.start)+work.slice(time.end)}
  const nameMatch=/(?:my\s+name\s+is|name\s*(?:is|:|-|=))\s+([A-Za-z][A-Za-z.'-]*(?:\s+[A-Za-z][A-Za-z.'-]*){0,3}?)(?=\s*(?:[,.;\n]|\band\b|\bborn\b|\bon\b|\bat\b|\bdob\b|\bdate\b|\btime\b|$))/i.exec(work);
  if(nameMatch){out.name=nameMatch[1].replace(/[\s.,'-]+$/,'').trim();work=work.replace(nameMatch[0],' ')}
  if(!out.name){
    const self=/(?:\b[Ii]\s*am|\b[Ii]'m|\b[Mm]yself|\b[Tt]his\s+is)\s+([A-Z][a-z'-]+(?:\s+[A-Z][a-z'-]+){0,2})(?=\s*(?:[,.;\n]|\bborn\b|\bon\b|\bat\b|\bfrom\b|$))/.exec(work);
    if(self&&!NOT_NAME.test(self[1])){out.name=self[1].trim();work=work.replace(self[0],' ')}
  }
  if(!out.name){
    const lead=/^\s*([A-Za-z][A-Za-z.'-]*(?: [A-Za-z][A-Za-z.'-]*){0,3})\s*[,;:-]\s*(?=\S)/.exec(work);
    if(lead&&!NOT_NAME.test(lead[1])&&lead[1].split(/\s+/).every(w=>!FILLER_WORD.test(w))&&(out.dob||out.time||out.latitude!==undefined)){out.name=lead[1].trim();work=work.replace(lead[0],' ')}
  }
  if(!out.name&&(out.dob||out.time)){
    const tail=/(?:^|[\s,;])name\s*(?:is\s+)?([A-Za-z][A-Za-z.'-]*(?:\s+[A-Za-z][A-Za-z.'-]*){0,2})\s*$/i.exec(raw);
    if(tail&&!NOT_NAME.test(tail[1])){out.name=tail[1].trim();work=work.replace(tail[0],' ')}
  }
  if(!out.name&&(out.dob||out.time)){
    const pre=/^\s*([A-Za-z][A-Za-z.'-]*(?:\s+[A-Za-z][A-Za-z.'-]*)?)\s+(?:(?:born|dob)\s*(?:on|:|-)?\s*)?(?=\d)/.exec(raw);
    if(pre&&!NOT_NAME.test(pre[1])&&pre[1].split(/\s+/).every(w=>!FILLER_WORD.test(w))){out.name=pre[1].trim();work=work.replace(pre[1],' ')}
  }
  const labeled=/(?:birth\s*place|place\s*of\s*birth|pob|place|city|location|born\s+(?:in|at)|birth\s*city)\s*(?:is|=|:|-|–)?\s*([^\n;|]+)/i.exec(work);
  if(labeled){const place=cleanPlace(labeled[1]);if(place)out.place=place}
  if(!out.place&&(out.dob||out.time||out.latitude!==undefined)){ // "… at 7:20 pm in Raipur, Chhattisgarh." → the words after in/from
    const at=/\b(?:in|from)\s+((?:\p{Lu}[\p{L}'.-]*)(?:[ \t]*,?[ \t]*\p{Lu}[\p{L}'.-]*){0,4})/u.exec(work.replace(/(?:^|[.!?\n])\s*(?:when|what|how|will|why|which|where|who|kab|kya|kaise|kaisa|kaisi|should|can|could|would|is|are|do|does|tell|batao|bataiye)\b[^.?!\n]*\?/gi,' '));
    if(at){const place=cleanPlace(at[1]);if(place&&!NOT_NAME.test(place))out.place=place}
  }
  if(!out.place&&(out.dob||out.time||out.latitude!==undefined)){
    const leftover=work.replace(/(?:^|[.!?\n])\s*(?:when|what|how|will|why|which|where|who|kab|kya|kaise|kaisa|kaisi|should|can|could|would|is|are|do|does|tell|batao|bataiye)\b[^.?!\n]*\?/gi,' ').replace(/\b(?:give|tell|show|can|could|would|what|whats|how|why|need|want|let|explain|predict|check|also|overall|full|complete|reading|read)\b.*$/i,' ').replace(/[0-9]+/g,' ').replace(/[;:|()\/\\\-–—_.!?'"]+/g,' ').replace(FILLER,' ').replace(/\s*,\s*/g,', ').replace(/(?:,\s*)+/g,', ').replace(/^[,\s]+|[,\s]+$/g,'').replace(/[ \t]+/g,' ').trim();
    const place=cleanPlace(leftover);if(place&&/^[\p{L}\s,]+$/u.test(place)&&place.split(/[\s,]+/).filter(Boolean).length<=6)out.place=place;
  }
  if(out.latitude!==undefined&&!out.place)out.place=`${out.latitude}, ${out.longitude}`;
  if(!out.dob&&!out.time&&out.latitude===undefined&&!out.place&&!out.name&&options.awaiting&&options.expect==='name'){
    const bare=raw.replace(/[.!]+$/,'').trim().replace(/^(?:it\s+is|it'?s|its|my\s+name\s+is|i\s*am|i'm|myself|this\s+is)\s+/i,'');
    if(/^[\p{L}][\p{L}.'-]*(?:\s+[\p{L}][\p{L}.'-]*){0,3}$/u.test(bare)&&!NOT_NAME.test(bare))out.name=bare;
  }
  if(!out.dob&&!out.time&&out.latitude===undefined&&!out.place&&!out.name&&options.awaiting){
    const bare=raw.replace(/[.!]+$/,'').trim();
    if(/^[\p{L}\s,.'-]+$/u.test(bare)&&bare.split(/\s+/).length<=7){const place=cleanPlace(bare.replace(/^(?:it\s+is|it'?s|its|is|in|at|from|born\s+(?:in|at)|my\s+birth\s*place\s+is)\s+/i,''));if(place)out.place=place}
  }
  if(/\n/.test(raw.trim())){
    const lines=raw.split(/\n+/).map(line=>line.trim()).filter(Boolean),found={};
    for(const original of lines){
      let line=original.replace(/^[-•*\d.)\s]+(?=[A-Za-z])/,'');let label='';
      const lm=/^(name\w?|full\s*name|dob|date(?:\s*of\s*birth)?|birth\s*date|time(?:\s*of\s*birth)?|birth\s*time|tob|place(?:\s*of\s*birth)?|birth\s*place|pob|city|location)\b\s*[:;=\-–]*\s*/i.exec(line);
      if(lm){label=lm[1].toLowerCase();line=line.slice(lm[0].length)}
      const d=findDate(line);if(d)line=line.slice(0,d.start)+' '+line.slice(d.end);
      const t=findTime(line);if(t)line=line.slice(0,t.start)+' '+line.slice(t.end);
      line=line.replace(/[\s,;:.-]+$/,'').replace(/^[\s,;:.-]+/,'').trim();
      if(!line||/^\d+$/.test(line)||/^\d{1,2}\s*\.\s*\d{2}$/.test(line))continue;
      if(/^name/.test(label)||/^full/.test(label)){found.name=line;continue}
      if(/^(?:place|birth\s*place|pob|city|location)/.test(label)){const place=cleanPlace(line);if(place)found.place=place;continue}
      if(label)continue;
      const words=line.split(/\s+/);
      if(!found.name&&!/,/.test(line)&&words.length<=4&&/^[\p{L}][\p{L}.'-]*(?:\s+[\p{L}][\p{L}.'-]*)*$/u.test(line)&&!NOT_NAME.test(line)&&lines.length>=3){found.name=line;continue}
      if(!found.place){const place=cleanPlace(line);if(place&&/\p{L}/u.test(place))found.place=place}
    }
    if(found.name)out.name=found.name;
    if(found.place&&out.latitude===undefined)out.place=found.place;
  }
  out.found=['dob','time','place','name'].filter(key=>out[key]).length;
  return out;
}
function merge(base,next){const merged={...(base||{})};for(const key of ['dob','time','place','name','latitude','longitude']){if(next&&next[key]!==undefined&&next[key]!=='')merged[key]=next[key]}if(next&&next.place&&next.latitude===undefined&&base&&base.place!==next.place){delete merged.latitude;delete merged.longitude}return merged}
function expecting(birth){const list=missing(birth);return list.length===1&&list[0]==='name'?'name':'place'}
function missing(birth){const list=[];if(!birth||!birth.name)list.push('name');if(!birth||!birth.dob)list.push('date of birth');if(!birth||!birth.time)list.push('exact birth time');if(!birth||!birth.place)list.push('birthplace');return list}
function joinList(items){return items.length<2?items.join(''):items.length===2?items.join(' and '):`${items.slice(0,-1).join(', ')} and ${items.at(-1)}`}
function askMissing(birth,label='Kundli'){const have=[],need=[];const rows=[['Name','name',birth&&birth.name],['Date of birth','dob',birth&&birth.dob],['Exact time of birth','time',birth&&birth.time],['Place of birth','place',birth&&birth.place]];rows.forEach(([title,,value])=>{(value?have:need).push(value?`- **${title}:** ${value}`:`- **${title}**`)});return `${have.length?`**Got so far**\n${have.join('\n')}\n\n`:''}**Still needed to calculate your ${label}**\n${need.join('\n')}\n\nSend them naturally, for example “Asha Verma, 12 April 1992, 8:30 AM, Raipur”.`}
return{parse,merge,missing,expecting,askMissing,findDate,findTime};
});
