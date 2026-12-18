const test=require('node:test'),assert=require('node:assert/strict');
const loadFresh=()=>{delete require.cache[require.resolve('../src/ai/jeevaniti-catalog')];return require('../src/ai/jeevaniti-catalog')};
test('recommendation feed does not depend on the products feed and excludes explicitly inactive profiles',async()=>{
  const previous=global.fetch;
  global.fetch=async url=>{
    assert.match(String(url),/astrologers/);
    return {ok:true,json:async()=>({profiles:[
      {name:'Marriage Directory Example',slug:'marriage-example',specialities:['Marriage'],years:8},
      {name:'Career Directory Example',slug:'career-example',specialities:['Career','Job'],years:4},
      {name:'Inactive Directory Example',slug:'inactive-example',specialities:['Career','Job'],years:40,active:false}
    ]})};
  };
  try{
    const result=await loadFresh().recommend({topic:'career नौकरी',kind:'astrologer'});
    assert.equal(result.source,'live');
    assert.equal(result.astrologers[0].name,'Career Directory Example');
    assert.ok(!result.astrologers.some(a=>a.name.includes('Inactive')));
  }finally{global.fetch=previous}
});
test('actual empty live directory is not replaced by old names',async()=>{
  const previous=global.fetch;global.fetch=async()=>({ok:true,json:async()=>({profiles:[]})});
  try { const r=await loadFresh().recommend({kind:'astrologer'});assert.equal(r.source,'live');assert.deepEqual(r.astrologers,[]); }
  finally{global.fetch=previous}
});
test('cold directory outage still returns snapshot names rather than silently dropping results',async()=>{
  const previous=global.fetch;global.fetch=async()=>{throw new Error('offline')};
  try { const r=await loadFresh().recommend({topic:'career',kind:'astrologer'});assert.equal(r.source,'snapshot');assert.ok(r.astrologers.length); }
  finally{global.fetch=previous}
});
