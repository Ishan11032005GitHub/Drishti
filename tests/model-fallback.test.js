const test=require('node:test'),assert=require('node:assert/strict');
test('falls back to another model when the first fails',async()=>{
  const {createSemanticConsultation}=require('../src/ai/consultation-engine');
  const calls=[];const real=global.fetch;
  global.fetch=async(url)=>{calls.push(String(url));if(/primary-x/.test(url))return{ok:false,status:500,json:async()=>({error:{message:'boom'}})};
    return{ok:true,status:200,json:async()=>({candidates:[{content:{parts:[{text:'{"intent":"x","lifeDomain":"general","needsClarification":false,"relevantCharts":[],"relevantHouses":[],"answer":"Dasha ke hisaab se past me padhai ka dabav tha.","confidence":"medium","safetyNotes":[]}'}]}}]})}};
  try{const r=await createSemanticConsultation({geminiApiKey:'k',geminiModel:'primary-x',geminiFallbackModels:'second-y',aiTimeoutMs:5000},{message:'past batao',chart:{placements:{}}});
    assert.match(r.answer,/Dasha/);assert.ok(calls.some(u=>/second-y/.test(u)))}finally{global.fetch=real}
});
