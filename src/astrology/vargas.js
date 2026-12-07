const {SIGNS,SIGN_LORDS}=require('./constants');
const {dignity}=require('./derived-facts');

const VARGAS=Object.freeze([
  {key:'D1',division:1,name:'Rashi',focus:'Natal foundation'},
  {key:'D2',division:2,name:'Hora',focus:'Wealth and resources'},
  {key:'D3',division:3,name:'Drekkana',focus:'Siblings and courage'},
  {key:'D4',division:4,name:'Chaturthamsha',focus:'Fortune and property'},
  {key:'D7',division:7,name:'Saptamsha',focus:'Children and legacy'},
  {key:'D9',division:9,name:'Navamsha',focus:'Dharma and partnership'},
  {key:'D10',division:10,name:'Dashamsha',focus:'Career and public work'},
  {key:'D12',division:12,name:'Dwadashamsha',focus:'Parents and ancestry'},
  {key:'D16',division:16,name:'Shodashamsha',focus:'Comforts and vehicles'},
  {key:'D20',division:20,name:'Vimshamsha',focus:'Worship and spiritual practice'},
  {key:'D24',division:24,name:'Siddhamsha',focus:'Learning and knowledge'},
  {key:'D27',division:27,name:'Bhamsha',focus:'Strengths and weaknesses'},
  {key:'D30',division:30,name:'Trimshamsha',focus:'Challenges and adversity'},
  {key:'D40',division:40,name:'Khavedamsha',focus:'Maternal lineage'},
  {key:'D45',division:45,name:'Akshavedamsha',focus:'Paternal lineage'},
  {key:'D60',division:60,name:'Shashtiamsha',focus:'Fine karmic indications'}
]);

const mod=value=>((value%12)+12)%12;
const modality=signIndex=>signIndex%3;
const isOddSign=signIndex=>signIndex%2===0;
function regularPart(degree,division){return Math.min(division-1,Math.floor((degree+1e-10)/(30/division)))}
function trimsamsha(signIndex,degree){const odd=isOddSign(signIndex),limits=odd?[5,10,18,25,30]:[5,12,20,25,30],signs=odd?[0,10,8,2,6]:[1,5,11,9,7];let start=0;for(let i=0;i<limits.length;i++){if(degree<limits[i]||i===limits.length-1)return{signIndex:signs[i],degree:(degree-start)/(limits[i]-start)*30};start=limits[i]}throw new Error('Unable to calculate D30')}

function vargaPosition(longitude,division){const signIndex=Math.floor(longitude/30),degree=((longitude%30)+30)%30,part=regularPart(degree,division),within=(degree-part*(30/division))*division;let target;
  switch(division){
    case 1:target=signIndex;break;
    case 2:target=isOddSign(signIndex)?(part===0?4:3):(part===0?3:4);break;
    case 3:target=signIndex+part*4;break;
    case 4:target=signIndex+part*3;break;
    case 7:target=signIndex+(isOddSign(signIndex)?part:6+part);break;
    case 9:target=[signIndex,signIndex+8,signIndex+4][modality(signIndex)]+part;break;
    case 10:target=signIndex+(isOddSign(signIndex)?part:8+part);break;
    case 12:target=signIndex+part;break;
    case 16:target=[0,4,8][modality(signIndex)]+part;break;
    case 20:target=[0,8,4][modality(signIndex)]+part;break;
    case 24:target=(isOddSign(signIndex)?4:3)+part;break;
    case 27:target=[0,3,6,9][signIndex%4]+part;break;
    case 30:return trimsamsha(signIndex,degree);
    case 40:target=(isOddSign(signIndex)?0:6)+part;break;
    case 45:target=[0,4,8][modality(signIndex)]+part;break;
    case 60:target=signIndex+part;break;
    default:throw new Error(`Unsupported divisional chart D${division}`)
  }
  return{signIndex:mod(target),degree:+within.toFixed(4)};
}

function buildDivisionalChart(definition,ascendant,placements){const asc=vargaPosition(ascendant.longitude,definition.division),mapped={};for(const[name,planet]of Object.entries(placements)){const position=vargaPosition(planet.longitude,definition.division);mapped[name]={...position,sign:SIGNS[position.signIndex],house:mod(position.signIndex-asc.signIndex)+1}}
  const lordships=SIGN_LORDS.reduce((map,lord,signIndex)=>{(map[lord]??=[]).push(mod(signIndex-asc.signIndex)+1);return map},{}),derived={planets:Object.fromEntries(Object.entries(mapped).map(([name,planet])=>[name,{dignity:dignity(name,planet.signIndex*30+planet.degree)}])),lordships,scope:'Divisional-chart sign dignity and whole-sign lordships only; D1 combustion, aspects and Yoga rules are not projected onto divisional charts.'};
  return{...definition,ascendant:{...asc,sign:SIGNS[asc.signIndex]},placements:mapped,derived,rulesVersion:'parashara-shodashavarga-1.0.0'};
}

function calculateShodashavarga(ascendant,placements){return Object.fromEntries(VARGAS.map(definition=>[definition.key,buildDivisionalChart(definition,ascendant,placements)]))}

module.exports={VARGAS,vargaPosition,calculateShodashavarga};
