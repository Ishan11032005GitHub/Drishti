'use strict';
// Ashtakoota (36-point) Kundli matching from the Moon sign and Nakshatra of each chart.
const SIGNS=['Aries','Taurus','Gemini','Cancer','Leo','Virgo','Libra','Scorpio','Sagittarius','Capricorn','Aquarius','Pisces'];
const LORDS=['Mars','Venus','Mercury','Moon','Sun','Mercury','Venus','Mars','Jupiter','Saturn','Saturn','Jupiter'];
const NAK=['Ashwini','Bharani','Krittika','Rohini','Mrigashira','Ardra','Punarvasu','Pushya','Ashlesha','Magha','Purva Phalguni','Uttara Phalguni','Hasta','Chitra','Swati','Vishakha','Anuradha','Jyeshtha','Moola','Purva Ashadha','Uttara Ashadha','Shravana','Dhanishta','Shatabhisha','Purva Bhadrapada','Uttara Bhadrapada','Revati'];
const GANA=['D','M','R','M','D','M','D','D','R','R','M','M','D','R','D','R','D','R','R','M','M','D','R','R','M','M','D'];
const NADI=['A','M','N','N','M','A','A','M','N','N','M','A','A','M','N','N','M','A','A','M','N','N','M','A','A','M','N'];
const YONI=['Horse','Elephant','Sheep','Serpent','Serpent','Dog','Cat','Sheep','Cat','Rat','Rat','Cow','Buffalo','Tiger','Buffalo','Tiger','Deer','Deer','Dog','Monkey','Mongoose','Monkey','Lion','Horse','Lion','Cow','Elephant'];
const YONI_ENEMY=[['Cow','Tiger'],['Elephant','Lion'],['Horse','Buffalo'],['Dog','Deer'],['Serpent','Mongoose'],['Monkey','Sheep'],['Cat','Rat']];
const VARNA=[2,1,0,3,2,1,0,3,2,1,0,3].map(rank=>rank); // Aries..Pisces -> Kshatriya2, Vaishya1, Shudra0, Brahmin3
const VASHYA=['C','C','M','J','V','M','M','K','C','C','J','J']; // Chatushpada, Manava, Jalachara, Vanachara, Keeta
const FRIENDS={Sun:{f:['Moon','Mars','Jupiter'],e:['Venus','Saturn']},Moon:{f:['Sun','Mercury'],e:[]},Mars:{f:['Sun','Moon','Jupiter'],e:['Mercury']},Mercury:{f:['Sun','Venus'],e:['Moon']},Jupiter:{f:['Sun','Moon','Mars'],e:['Mercury','Venus']},Venus:{f:['Mercury','Saturn'],e:['Sun','Moon']},Saturn:{f:['Mercury','Venus'],e:['Sun','Moon','Mars']}};
const GANA_SCORE={DD:6,DM:6,DR:1,MD:5,MM:6,MR:0,RD:1,RM:0,RR:6};
const GANA_NAME={D:'Deva',M:'Manushya',R:'Rakshasa'},NADI_NAME={A:'Adi',M:'Madhya',N:'Antya'};
const short=value=>{const m=String(value||'').match(/\(([^)]+)\)/);return(m?m[1]:String(value||'')).trim()};
const signIndex=sign=>SIGNS.findIndex(name=>name.toLowerCase()===short(sign).toLowerCase());
const nakIndex=name=>NAK.findIndex(item=>item.toLowerCase().replace(/\s+/g,'')===String(name||'').toLowerCase().replace(/[\s-]+/g,''));
const relation=(a,b)=>a===b?'f':FRIENDS[a]?.f.includes(b)?'f':FRIENDS[a]?.e.includes(b)?'e':'n';
function maitri(la,lb){if(la===lb)return 5;const x=relation(la,lb),y=relation(lb,la),k=[x,y].sort().join('');return k==='ff'?5:k==='fn'?4:k==='nn'?3:k==='ef'?1:k==='en'?0.5:0}
function mangalDosha(chart){const mars=chart.placements?.Mars;return Boolean(mars&&[1,2,4,7,8,12].includes(mars.house))}
function person(chart){const s=signIndex(chart.moonSign),n=nakIndex(chart.nakshatra?.name);if(s<0||n<0)throw new Error('Moon sign or nakshatra unavailable for matching.');return{s,n,sign:SIGNS[s],nakshatra:NAK[n]}}
function match(boyChart,girlChart){
  const b=person(boyChart),g=person(girlChart),kootas=[];
  const add=(name,score,max,detail)=>kootas.push({name,score,max,detail});
  add('Varna',VARNA[b.s]>=VARNA[g.s]?1:0,1,'Temperament and ego compatibility');
  const vb=VASHYA[b.s],vg=VASHYA[g.s];add('Vashya',vb===vg?2:(vb==='K'||vg==='K'||vb==='V'||vg==='V')&&vb!==vg?0:1,2,'Mutual attraction and influence (simplified table)');
  // Inclusive counting in both directions; remainder 3, 5 or 7 is unfavourable.
  const t1=((g.n-b.n+27)%27)%9+1,t2=((b.n-g.n+27)%27)%9+1,bad=x=>[3,5,7].includes(x);
  add('Tara',3-(bad(t1)?1.5:0)-(bad(t2)?1.5:0),3,'Traditional birth-star compatibility');
  // B.V. Raman, Muhurtha, Marriage chapter, Yoni Kuta: Krittika/Chitra = 1.
  // Remaining non-enemy pairs still use the legacy simplified score.
  const yb=YONI[b.n],yg=YONI[g.n];add('Yoni',yb===yg?4:YONI_ENEMY.some(p=>p.includes(yb)&&p.includes(yg))?0:([yb,yg].includes('Sheep')&&[yb,yg].includes('Tiger'))?1:2,4,`Physical and instinctive compatibility (${yb} / ${yg}; simplified table)`);
  add('Graha Maitri',maitri(LORDS[b.s],LORDS[g.s]),5,`Mental compatibility (${LORDS[b.s]} / ${LORDS[g.s]})`);
  add('Gana',GANA_SCORE[GANA[b.n]+GANA[g.n]],6,`Nature and temperament (${GANA_NAME[GANA[b.n]]} / ${GANA_NAME[GANA[g.n]]})`);
  const d=((g.s-b.s+12)%12)+1,bhakootBad=[2,12,5,9,6,8].includes(d);add('Bhakoot',bhakootBad?0:7,7,'Emotional bond, family and prosperity');
  add('Nadi',NADI[b.n]!==NADI[g.n]?8:0,8,`Traditional Nadi compatibility (${NADI_NAME[NADI[b.n]]} / ${NADI_NAME[NADI[g.n]]})`);
  const total=kootas.reduce((sum,k)=>sum+k.score,0),mb=mangalDosha(boyChart),mg=mangalDosha(girlChart);
  const verdict=total>=28?'Excellent match':total>=21?'Good match':total>=18?'Acceptable match':'Needs careful consideration';
  const notes=[];
  if(!kootas.find(k=>k.name==='Nadi').score)notes.push('Nadi dosha is present (same Nadi). Traditions treat this seriously; many have exceptions, so discuss with a qualified astrologer.');
  if(!kootas.find(k=>k.name==='Bhakoot').score)notes.push('Bhakoot dosha is present (moon signs fall in a 2/12, 5/9 or 6/8 relationship).');
  if(mb!==mg)notes.push(`Mangal dosha is present only in the ${mb?'boy':'girl'}'s chart, which traditions say should be balanced.`);
  else if(mb&&mg)notes.push('Mangal dosha is present in both charts from Lagna; cancellation is not established by this check alone.');
  return{total,max:36,verdict,kootas,boy:{moonSign:b.sign,nakshatra:b.nakshatra,mangalDosha:mb},girl:{moonSign:g.sign,nakshatra:g.nakshatra,mangalDosha:mg},notes};
}
module.exports={match};
