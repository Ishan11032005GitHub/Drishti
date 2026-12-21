const {calculateFineVimshottari}=require('../astrology/vimshottari');
const FINE_MARKER='**Fine Vimshottari periods (text only):**';
const FINE_PATTERN=/\b(?:sookshma|sukshma|sookshmadasha|sukshmadasha|prana\s+dasha|pranadasha|pran\s+dasha|sd\s+(?:lord|dasha|and prana))\b|सूक्ष्म|प्राण\s*दशा/iu;
const UPPER_PATTERN=/\b(?:mahadasha|antardasha|pratyantardasha|vimshottari|vimshottari dasha|dasha|dashas|bhukti)\b|महादशा|अंतर्दशा|प्रत्यंतर/iu;
const isText=payload=>!payload.conversation?.channel||payload.conversation.channel==='chat'||payload.conversation.channel==='text';
const hasFineDashaTerms=text=>FINE_PATTERN.test(String(text||''));
const isFineDashaQuery=payload=>isText(payload)&&hasFineDashaTerms(payload.message);
// Fine periods never enter the LLM, event rules, chart responses, or speech context.
function stripFineDashaLine(text){return String(text||'').split('\n').filter(line=>!line.trim().startsWith(FINE_MARKER)).join('\n').trim();}
function getFineDashaLine(payload,at=new Date()){
 if(!isText(payload))return '';
 const chart=payload.chart;
 if(!chart?.utc||!Number.isFinite(chart.placements?.Moon?.longitude))return '';
 try{
  const d=calculateFineVimshottari(chart.placements.Moon.longitude,new Date(chart.utc),at);
  const stamp=d.atUtc.slice(0,16).replace('T',' ')+' UTC';
  return FINE_MARKER+' Sookshma Dasha: '+d.sookshma.lord+' (subperiod of Pratyantardasha); Prana Dasha: '+d.prana.lord+' (subperiod of Sookshma), as of '+stamp+'.';
 }catch{return ''}
}
function directFineDashaPlan(payload,at=new Date()){
 const line=getFineDashaLine(payload,at);
 const answer=line||FINE_MARKER+' Sookshma Dasha is a subperiod of Pratyantardasha; Prana Dasha is a finer subperiod of Sookshma. A calculated birth chart is needed to identify your active lords.';
 return {intent:'descriptive-vimshottari',lifeDomain:'general',needsClarification:!line,relevantCharts:[],relevantHouses:[],answer,confidence:line?'high':'medium',safetyNotes:[]};
}
function appendFineDasha(plan,payload,at=new Date()){
 if(!plan?.answer||!isText(payload))return plan;
 // Show the line only for a substantive dated Dasha answer or a Dasha question, never unrelated chat.
 if(!UPPER_PATTERN.test(plan.answer)&&!UPPER_PATTERN.test(payload.message||'')&&!isFineDashaQuery(payload))return plan;
 // In a long chat, show it once; again only when the person asks about the Dasha itself.
 if(!UPPER_PATTERN.test(payload.message||'')&&!isFineDashaQuery(payload)&&(payload.history||[]).some(t=>t&&t.role==='assistant'&&String(t.content||'').includes(FINE_MARKER)))return plan;
 const line=getFineDashaLine(payload,at);
 if(!line)return plan;
 return {...plan,answer:stripFineDashaLine(plan.answer)+'\n\n'+line};
}
module.exports={FINE_MARKER,hasFineDashaTerms,isFineDashaQuery,isText,stripFineDashaLine,getFineDashaLine,directFineDashaPlan,appendFineDasha};
