const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'..'),lv=fs.readFileSync(path.join(root,'live-voice.js'),'utf8');
process.env.JEEVANITI_SITE='https://jeevaniti.invalid';
const cat=require('../src/ai/jeevaniti-catalog');
test('Drishti speaks with a female voice and feminine grammar',()=>{
  assert.match(lv,/VOICE = "Sulafat"/);
  assert.match(require('../src/ai/live-token').VOICE,/^(Sulafat|Kore|Aoede|Leda)$/);
  assert.match(lv,/main batati hoon/);
});
test('voice agent recommends Jeevan Niti astrologers and products, never "find one yourself"',()=>{
  assert.match(lv,/name: "recommend_jeevaniti"/);
  assert.match(lv,/Never tell them to find, search for or visit an astrologer on their own/);
  assert.match(lv,/JEEVAN NITI CATALOG/);
  assert.doesNotMatch(lv,/consulting a senior astrologer/);
});
test('video call uses the chosen AI astrologer name, not Drishti',()=>{
  assert.doesNotMatch(lv,/Call connected\. You are Drishti\./);
  assert.match(lv,/var me = \(S\.persona && S\.persona\.name\) \|\| "Drishti"/);
  assert.match(lv,/never say Drishti, Drishti AI/);
  assert.doesNotMatch(lv,/one of Drishti's AI astrologers/);
});
test('recommendations match the topic and link to jeevaniti.com (offline fallback)',async()=>{
  const career=await cat.recommend({topic:'career growth naukri'});
  assert.ok(career.astrologers.length>=1);
  assert.match(career.astrologers[0].specialities.join(' '),/Career/);
  assert.ok(career.products.some(p=>/Pyrite|Dhan|Tiger/i.test(p.title)));
  const love=await cat.recommend({topic:'love relationship',kind:'product'});
  assert.equal(love.astrologers.length,0);
  assert.match(love.products[0].title,/Rose Quartz/);
  for(const x of [...career.astrologers,...career.products])assert.match(x.url,/^https:\/\/jeevaniti\.invalid\/(pages\/astrologer-|products\/)/);
  assert.match(await cat.promptBlock(),/JEEVANITI ASTROLOGERS[\s\S]*JEEVANITI PRODUCTS/);
});
