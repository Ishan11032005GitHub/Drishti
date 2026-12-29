const test=require('node:test'),assert=require('node:assert/strict');
const eng=require('../src/ai/consultation-engine');
const questions=['Hi','Recommend a human astrologer','Who should I talk to about marriage?', 'Mujhe jyotishi se baat karni hai','Can you book a session?', 'Is my career changing?', 'What about my family?', 'What is my next step?', 'Tell me about my chart', 'Can you explain my Dasha?', 'What should I focus on?'];
for(const [n,message] of questions.entries())test('direct consultation: '+message,async t=>{
  const original=global.fetch;
  t.after(()=>{global.fetch=original});
  const answer='Which part of this would you like to explore together?';
  let calls=0;
  global.fetch=async(url,options)=>{
    assert.match(String(url),/generativelanguage/);
    const input=JSON.parse(options.body);
    assert.match(input.systemInstruction.parts[0].text,/Handle the consultation yourself/);
    assert.doesNotMatch(JSON.stringify(input),/CONSULTATION MOMENT|pages\/astrologer/);
    calls++;
    return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify({answer,lifeDomain:'general',intent:'consultation',confidence:'medium',relevantCharts:[],relevantHouses:[],safetyNotes:[]})}]}}]})};
  };
  const history=Array.from({length:n},(_,j)=>({role:j%2?'assistant':'user',content:'Career and family questions'}));
  const result=await eng.createSemanticConsultation({geminiApiKey:'test',geminiModel:'test'},{message,history});
  assert.equal(calls,1);
  assert.equal(result.answer,answer);
});
