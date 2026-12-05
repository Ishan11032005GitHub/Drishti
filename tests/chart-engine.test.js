const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('path');
const {calculateChart,calculateTransit,resolvePlace}=require('../src/astrology/chart-engine');
const {validateBirthInput,ValidationError}=require('../src/contracts/chart-contract');

const rootDir=path.resolve(__dirname,'..');
const sample={dob:'2005-03-11',time:'19:20',place:'Raipur, Chhattisgarh, India',utcOffset:5.5};

test('validated reference chart remains stable',async()=>{const chart=await calculateChart(sample,{rootDir,at:new Date('2026-12-01T00:00:00Z')});assert.equal(chart.schemaVersion,'1.0.0');assert.equal(chart.ascendant.sign,'Kanya (Virgo)');assert.ok(Math.abs(chart.ascendant.degree-13.95)<0.05);assert.equal(chart.moonSign,'Meena (Pisces)');assert.equal(chart.nakshatra.name,'Uttara Bhadrapada');assert.equal(chart.nakshatra.pada,3);assert.equal(chart.dasha.mahadasha.lord,'Mercury');assert.equal(Object.keys(chart.placements).length,9);assert.equal(chart.placements.Saturn.house,10);assert.equal(chart.derived.lordships.Mercury.includes(1),true)});

test('explicit coordinates override city lookup',()=>{assert.deepEqual(resolvePlace('Unknown',21.2514,81.6296),[21.2514,81.6296,'provided coordinates'])});

test('invalid birth profiles return structured validation errors',()=>{assert.throws(()=>validateBirthInput({dob:'2025-02-30',time:'25:61',place:''}),error=>error instanceof ValidationError&&error.details.length>=3)});

test('derived facts are deterministic and typed',async()=>{const chart=await calculateChart(sample,{rootDir,at:new Date('2026-12-01T00:00:00Z')});assert.equal(typeof chart.derived.planets.Mercury.retrograde,'boolean');assert.ok(Array.isArray(chart.derived.conjunctions));assert.ok(Array.isArray(chart.derived.aspects));assert.ok(chart.derived.aspects.every(aspect=>aspect.toHouse>=1&&aspect.toHouse<=12))});

test('derived reasoning separates debility cancellation and Yoga formation',async()=>{const chart=await calculateChart(sample,{rootDir,at:new Date('2026-12-01T00:00:00Z')}),mercury=chart.derived.cancellations.find(item=>item.planet==='Mercury'),vimala=chart.derived.yogas.find(item=>item.name.startsWith('Vimala'));assert.equal(mercury.status,'cancellation-candidate');assert.ok(mercury.conditions.some(condition=>condition.includes('sign exchange')));assert.equal(vimala.formingPlanet,'Sun');assert.equal(vimala.sourceHouse,12);assert.equal(vimala.placementHouse,6);assert.equal(vimala.modifiers.conjunctPlanets.includes('Venus'),true)});

test('reference chart includes sixteen personalized divisional charts',async()=>{const chart=await calculateChart(sample,{rootDir,at:new Date('2026-12-01T00:00:00Z')});assert.equal(Object.keys(chart.divisionalCharts).length,16);assert.equal(chart.divisionalCharts.D1.ascendant.sign,'Kanya (Virgo)');assert.equal(chart.divisionalCharts.D9.rulesVersion,'parashara-shodashavarga-1.0.0')});

test('Moon and Sun reference charts rebase houses without changing longitudes',async()=>{const chart=await calculateChart(sample,{rootDir,at:new Date('2026-12-01T00:00:00Z')});assert.equal(chart.referenceCharts.Moon.ascendant.sign,chart.placements.Moon.sign);assert.equal(chart.referenceCharts.Sun.ascendant.sign,chart.placements.Sun.sign);assert.equal(chart.referenceCharts.Moon.placements.Moon.house,1);assert.equal(chart.referenceCharts.Sun.placements.Sun.house,1);assert.equal(chart.referenceCharts.Moon.placements.Saturn.longitude,chart.placements.Saturn.longitude)});

test('transit snapshots use the requested instant and deterministic placements',async()=>{const transit=await calculateTransit({date:'2026-12-01',time:'12:00',place:'Raipur',utcOffset:5.5},{rootDir});assert.equal(transit.type,'sidereal-transit-snapshot');assert.equal(transit.targetUtc,'2026-12-01T06:30:00.000Z');assert.equal(Object.keys(transit.placements).length,9);assert.ok(Object.values(transit.placements).every(planet=>planet.house>=1&&planet.house<=12))});

test('mean-node Rahu transition in December 2026 is calculated rather than recalled',async()=>{const first=await calculateTransit({date:'2026-12-01',time:'12:00',place:'Raipur',utcOffset:5.5},{rootDir}),middle=await calculateTransit({date:'2026-12-15',time:'12:00',place:'Raipur',utcOffset:5.5},{rootDir}),last=await calculateTransit({date:'2026-12-31',time:'12:00',place:'Raipur',utcOffset:5.5},{rootDir});assert.equal(first.placements.Rahu.sign,'Kumbha (Aquarius)');assert.equal(middle.placements.Rahu.sign,'Makara (Capricorn)');assert.equal(last.placements.Rahu.sign,'Makara (Capricorn)')});
