const {SIGN_LORDS}=require('./constants');
const norm=x=>((x%360)+360)%360;
const separation=(a,b)=>{const d=Math.abs(norm(a)-norm(b));return Math.min(d,360-d)};
const EXALTATION={Sun:0,Moon:30,Mars:270,Mercury:150,Jupiter:90,Venus:330,Saturn:180};
const DEBILITATION={Sun:180,Moon:210,Mars:90,Mercury:330,Jupiter:270,Venus:150,Saturn:0};
const COMBUST_ORB={Moon:12,Mars:17,Mercury:14,Jupiter:11,Venus:10,Saturn:15};
const OWN_SIGNS={Sun:[4],Moon:[3],Mars:[0,7],Mercury:[2,5],Jupiter:[8,11],Venus:[1,6],Saturn:[9,10]};
const MOOLATRIKONA={Sun:{signIndex:4,start:0,end:20},Moon:{signIndex:1,start:4,end:30},Mars:{signIndex:0,start:0,end:12},Mercury:{signIndex:5,start:16,end:20},Jupiter:{signIndex:8,start:0,end:10},Venus:{signIndex:6,start:0,end:15},Saturn:{signIndex:10,start:0,end:20}};
const NATURAL_RELATIONSHIPS={
  Sun:{friends:['Moon','Mars','Jupiter'],enemies:['Venus','Saturn'],neutral:['Mercury']},
  Moon:{friends:['Sun','Mercury'],enemies:[],neutral:['Mars','Jupiter','Venus','Saturn']},
  Mars:{friends:['Sun','Moon','Jupiter'],enemies:['Mercury'],neutral:['Venus','Saturn']},
  Mercury:{friends:['Sun','Venus'],enemies:['Moon'],neutral:['Mars','Jupiter','Saturn']},
  Jupiter:{friends:['Sun','Moon','Mars'],enemies:['Venus','Mercury'],neutral:['Saturn']},
  Venus:{friends:['Mercury','Saturn'],enemies:['Sun','Moon'],neutral:['Mars','Jupiter']},
  Saturn:{friends:['Mercury','Venus'],enemies:['Sun','Moon','Mars'],neutral:['Jupiter']}
};
const ASPECT_ORDINALS={3:'3rd',4:'4th',5:'5th',7:'7th',8:'8th',9:'9th',10:'10th'};
function dignity(name,longitude){
  if(!(name in EXALTATION))return'not-applicable';
  const signIndex=Math.floor(norm(longitude)/30),degree=norm(longitude)%30;
  if(signIndex===EXALTATION[name]/30)return'exalted';
  if(signIndex===DEBILITATION[name]/30)return'debilitated';
  const moolatrikona=MOOLATRIKONA[name];
  if(signIndex===moolatrikona.signIndex&&degree>=moolatrikona.start&&degree<moolatrikona.end)return'moolatrikona';
  if(OWN_SIGNS[name].includes(signIndex))return'own-sign';
  return'neutral';
}
function aspectOffsets(name){return name==='Mars'?[4,7,8]:name==='Jupiter'?[5,7,9]:name==='Saturn'?[3,7,10]:[7]}
function aspectsHouse(name,fromHouse,toHouse){return aspectOffsets(name).some(offset=>((fromHouse+offset-2)%12)+1===toHouse)}
function deriveFacts(placements,ascIndex){const conjunctions=[],planetarySeparations=[],names=Object.keys(placements);for(let i=0;i<names.length;i++)for(let j=i+1;j<names.length;j++){const orb=separation(placements[names[i]].longitude,placements[names[j]].longitude),separationDegrees=+orb.toFixed(6);planetarySeparations.push({planets:[names[i],names[j]],separationDegrees});if(orb<=8)conjunctions.push({planets:[names[i],names[j]],orb:+orb.toFixed(2),separationDegrees})}
  const aspects=[];for(const[name,p]of Object.entries(placements)){for(const offset of aspectOffsets(name))aspects.push({planet:name,fromHouse:p.house,toHouse:((p.house+offset-2)%12)+1,type:`${ASPECT_ORDINALS[offset]}-house aspect`})}
  const lordships=SIGN_LORDS.reduce((map,lord,signIndex)=>{(map[lord]??=[]).push(((signIndex-ascIndex+12)%12)+1);return map},{});
  const planets=Object.fromEntries(Object.entries(placements).map(([name,p])=>{const signIndex=p.signIndex,degree=+(norm(p.longitude)%30).toFixed(6),moolatrikona=MOOLATRIKONA[name];return[name,{retrograde:name==='Rahu'||name==='Ketu'||p.longitudeSpeed<0,combust:name!=='Sun'&&name!=='Rahu'&&name!=='Ketu'&&separation(p.longitude,placements.Sun.longitude)<(COMBUST_ORB[name]||0),combustionOrbDegrees:COMBUST_ORB[name]||null,dignity:dignity(name,p.longitude),ownSign:OWN_SIGNS[name]?.includes(signIndex)||false,moolatrikona:Boolean(moolatrikona&&signIndex===moolatrikona.signIndex&&degree>=moolatrikona.start&&degree<moolatrikona.end),exaltationSignIndex:EXALTATION[name]===undefined?null:EXALTATION[name]/30,debilitationSignIndex:DEBILITATION[name]===undefined?null:DEBILITATION[name]/30}] }));
  const exchanges=[];for(const[name,p]of Object.entries(placements)){const dispositor=SIGN_LORDS[p.signIndex],other=placements[dispositor];if(other&&SIGN_LORDS[other.signIndex]===name&&name<dispositor)exchanges.push({planets:[name,dispositor],signs:[p.sign,other.sign]})}
  const naturalRelationships=Object.fromEntries(Object.entries(NATURAL_RELATIONSHIPS).map(([planet,relations])=>[planet,Object.fromEntries(Object.entries(NATURAL_RELATIONSHIPS).filter(([other])=>other!==planet).map(([other])=>[other,relations.friends.includes(other)?'friend':relations.enemies.includes(other)?'enemy':'neutral']))]));
  const functionalRoles=Object.fromEntries(Object.entries(lordships).map(([planet,houses])=>[planet,{houses:[...houses].sort((a,b)=>a-b),kendraLord:houses.some(house=>[1,4,7,10].includes(house)),trikonaLord:houses.some(house=>[1,5,9].includes(house)),upachayaLord:houses.some(house=>[3,6,10,11].includes(house)),dusthanaLord:houses.some(house=>[6,8,12].includes(house)),marakaHouseLord:houses.some(house=>[2,7].includes(house)),classification:'House-lord roles only; functional benefic/malefic judgment depends on the tradition and complete chart.'}]));
  const moonIndex=placements.Moon.signIndex,cancellations=[];for(const[name,p]of Object.entries(placements)){if(planets[name].dignity!=='debilitated')continue;const dispositor=SIGN_LORDS[p.signIndex],dp=placements[dispositor],conditions=[];if([1,4,7,10].includes(p.house))conditions.push('debilitated planet occupies a Kendra from Lagna');if(dp&&[1,4,7,10].includes(dp.house))conditions.push('dispositor occupies a Kendra from Lagna');const moonHouse=((p.signIndex-moonIndex+12)%12)+1,dispositorMoonHouse=dp?((dp.signIndex-moonIndex+12)%12)+1:null;if([1,4,7,10].includes(moonHouse))conditions.push('debilitated planet occupies a Kendra from Moon');if(dp&&[1,4,7,10].includes(dispositorMoonHouse))conditions.push('dispositor occupies a Kendra from Moon');if(dp&&aspectsHouse(dispositor,dp.house,p.house))conditions.push(`${dispositor} aspects the debilitated planet`);if(exchanges.some(exchange=>exchange.planets.includes(name)&&exchange.planets.includes(dispositor)))conditions.push(`sign exchange with dispositor ${dispositor}`);cancellations.push({planet:name,dispositor,conditions,status:conditions.length?'cancellation-candidate':'no-encoded-cancellation',caution:'Cancellation modifies debility; it does not automatically make the planet exalted or guarantee a Raja Yoga.'})}
  const dusthanas=[6,8,12],yogaDefinitions=[['Harsha',6],['Sarala',8],['Vimala',12]],yogas=[];for(const[yoga,sourceHouse]of yogaDefinitions){const signIndex=(ascIndex+sourceHouse-1)%12,lord=SIGN_LORDS[signIndex],placement=placements[lord];if(!placement||!dusthanas.includes(placement.house))continue;const conjunction=conjunctions.filter(item=>item.planets.includes(lord)).flatMap(item=>item.planets.filter(planet=>planet!==lord));yogas.push({name:`${yoga} Viparita Raja Yoga`,formingRule:`lord of house ${sourceHouse} (${lord}) occupies dusthana house ${placement.house}`,formingPlanet:lord,sourceHouse,placementHouse:placement.house,modifiers:{combust:planets[lord].combust,retrograde:planets[lord].retrograde,dignity:planets[lord].dignity,conjunctPlanets:[...new Set(conjunction)]},caution:'Formation and delivery are separate: dignity, combustion, conjunctions, Dasha and the complete chart modify results.'})}
  return{planets,conjunctions,planetarySeparations,aspects,lordships,naturalRelationships,functionalRoles,exchanges,cancellations,yogas,yogaCoverage:{implemented:['Harsha Viparita Raja Yoga','Sarala Viparita Raja Yoga','Vimala Viparita Raja Yoga'],notExhaustive:true,caution:'Only the named D1 rules are encoded. Other classical yogas and school-specific conditions are not evaluated.'},rules:{conjunctionOrbDegrees:8,combustionOrbsDegrees:COMBUST_ORB,moolatrikonaRanges:MOOLATRIKONA,naturalRelationships:'Parashari natural friendship table; nodes not classified'}}
}
module.exports={deriveFacts,separation,dignity};
