const test=require('node:test');
const assert=require('node:assert/strict');
const {VARGAS,vargaPosition,calculateShodashavarga}=require('../src/astrology/vargas');

test('the classical Shodashavarga set contains sixteen named charts',()=>{assert.equal(VARGAS.length,16);assert.deepEqual(VARGAS.map(item=>item.key),['D1','D2','D3','D4','D7','D9','D10','D12','D16','D20','D24','D27','D30','D40','D45','D60'])});

test('key Parashari mappings and exact boundaries are stable',()=>{assert.equal(vargaPosition(14.9999,2).signIndex,4);assert.equal(vargaPosition(15,2).signIndex,3);assert.equal(vargaPosition(30,2).signIndex,3);assert.equal(vargaPosition(3.3333334,9).signIndex,1);assert.equal(vargaPosition(40,24).signIndex,11);assert.equal(vargaPosition(12.5,60).signIndex,1)});

test('D30 uses unequal odd and even sign portions',()=>{assert.equal(vargaPosition(4.9,30).signIndex,0);assert.equal(vargaPosition(5,30).signIndex,10);assert.equal(vargaPosition(34.9,30).signIndex,1);assert.equal(vargaPosition(35,30).signIndex,5)});

test('all generated varga placements contain valid signs and houses',()=>{const placements={Sun:{longitude:320},Moon:{longitude:343},Rahu:{longitude:0.7},Ketu:{longitude:180.7}},charts=calculateShodashavarga({longitude:163.95},placements);assert.equal(Object.keys(charts).length,16);for(const chart of Object.values(charts)){assert.ok(chart.ascendant.signIndex>=0&&chart.ascendant.signIndex<12);for(const planet of Object.values(chart.placements)){assert.ok(planet.signIndex>=0&&planet.signIndex<12);assert.ok(planet.house>=1&&planet.house<=12)}}});
