const say=require('../../scripts/articulation/voice.cjs'),fs=require('fs');
const words=[['moon','en-us'],['five','en-us'],['see','en-us'],['माला','hi'],['पानी','hi'],['फूल','hi']];
for(const id of ['dev','gauri']){
 const pitch=id==='dev'?35:71;
 let audio=[],clips=[];
 function silence(ms){audio.push(...new Array(Math.round(ms*22.05)).fill(0))}
 function add(txt,lang,rate,p,kind){
  const {data,ph}=say(txt,lang,rate,p);
  const start=audio.length/22050;
  for(const x of data) audio.push(x);
  clips.push({txt,lang,rate,p,kind,start,end:audio.length/22050,ph});
  silence(kind==='dialog'?450:270);
 }
 silence(250);
 for(const w of [4,0,5,1,3,2])add(...words[w],149,pitch,"challenge");
 for(const [txt,lang] of words)add(txt,lang,178,pitch===35?65:41,"reference");
 add('How do you feel about moving home in May?','en-us',122,pitch,"dialog");
 add('मुझे अपने काम के बारे में बताइए।','hi',152,pitch,"dialog");
 add('आपकी कुंडली में बुध और शुक्र की स्थिति अच्छी है।','hi',216,pitch,"dialog");
 add('For your career,','en-us',180,pitch,'mixed');
 add('पहले अपनी पढ़ाई पूरी कीजिए।','hi',175,pitch,'mixed');
 add('Please keep building your skills and practice speaking with people before your next interview. Give yourself enough time to prepare.','en-us',222,pitch,'dialog');
 fs.writeFileSync(id+'.pcm',Buffer.from(Int16Array.from(audio,x=>Math.round(x*32767)).buffer));
 fs.writeFileSync(id+'.json',JSON.stringify(clips));
 console.log(id,audio.length/22050);
}
