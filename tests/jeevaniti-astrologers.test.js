const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'..');
test('recommends the astrologers whose specialities match the question, with their own booking pages',async()=>{
  const feed={profiles:[
    {slug:'acharya-mahesh-joshi',name:'Acharya Mahesh Joshi',yearsExperience:24,specialities:['Life Guidance','Career & Job','Business']},
    {slug:'meera-joshi',name:'Meera Joshi',yearsExperience:10,specialities:['Numerology','Vastu Shastra Training']},
    {slug:'acharya-dhanush-mishra',name:'Acharya Dhanush Mishra',yearsExperience:12,specialities:['Vastu Consultation','Marriage & Relationship Guidance']},
    {slug:'kavya-nair',name:'Kavya Nair',yearsExperience:9,specialities:['Love & Marriage','Relationships']},
  ]};
  const real=global.fetch;global.fetch=async u=>({ok:true,json:async()=>String(u).includes('astrologers')?feed:{products:[{title:'Raksha Bracelet',handle:'raksha-bracelet',variants:[{price:'599'}]}]}});
  delete require.cache[require.resolve('../src/ai/jeevaniti-catalog')];
  const cat=require('../src/ai/jeevaniti-catalog');
  try{
    const m=await cat.recommend({topic:'meri shaadi kab hogi',kind:'astrologer'});
    assert.ok(['Kavya Nair','Acharya Dhanush Mishra'].includes(m.astrologers[0].name),m.astrologers[0].name);
    assert.equal(m.products.length,0);
    assert.equal((await cat.recommend({topic:'career job change',kind:'astrologer'})).astrologers[0].name,'Acharya Mahesh Joshi');
    assert.match((await cat.recommend({topic:'vastu for my home',kind:'astrologer'})).astrologers.map(a=>a.name).join(),/Dhanush|Meera/);
    assert.equal(m.astrologers[0].url,'https://jeevaniti.com/pages/astrologer-'+(m.astrologers[0].name==='Kavya Nair'?'kavya-nair':'acharya-dhanush-mishra'));
    const block=await cat.promptBlock(true,true);
    assert.match(block,/Kavya Nair.*Love & Marriage.*https:\/\/jeevaniti\.com\/pages\/astrologer-kavya-nair/);
    assert.doesNotMatch(block,/PRODUCTS/);
  }finally{global.fetch=real}
});
test('text chat and voice pick topic-matched astrologers and never claim to be the only astrologer',()=>{
  const eng=fs.readFileSync(path.join(root,'src/ai/consultation-engine.js'),'utf8'),lv=fs.readFileSync(path.join(root,'live-voice.js'),'utf8');
  assert.match(eng,/whose specialities best match their question/);assert.match(eng,/JEEVAN NITI ASTROLOGER LIST/);
  assert.match(lv,/name: "show_astrologers"/);assert.match(lv,/Never say you are their only astrologer/);
  assert.match(lv,/VOICE = "Sulafat"/);
});
