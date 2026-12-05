const test=require('node:test');
const assert=require('node:assert/strict');
const {subperiods,calculateVimshottari}=require('../src/astrology/vimshottari');

test('subperiods start with the parent lord and follow canonical order',()=>{const start=new Date('2020-01-01T00:00:00Z'),end=new Date('2037-01-01T00:00:00Z'),periods=subperiods('Mercury',start,end);assert.deepEqual(periods.map(period=>period.lord),['Mercury','Ketu','Venus','Sun','Moon','Mars','Rahu','Jupiter','Saturn']);assert.equal(periods[0].start.toISOString(),start.toISOString());assert.equal(periods.at(-1).end.getTime(),end.getTime())});

test('Vimshottari hierarchy nests the active periods',()=>{const at=new Date('2026-12-01T00:00:00Z'),result=calculateVimshottari(345.56,new Date('2005-03-11T13:50:00Z'),at);assert.ok(result.mahadasha.start<=result.antardasha.start);assert.ok(result.antardasha.end<=result.mahadasha.end);assert.ok(result.antardasha.start<=result.pratyantardasha.start);assert.ok(result.pratyantardasha.end<=result.antardasha.end)});
