const fs=require('fs'),vm=require('vm');
let src=fs.readFileSync(__dirname+'/js/espeakng.worker.js','utf8')
.replace('var xhr=new XMLHttpRequest','return callback(Module.getPreloadedPackage());var xhr=new XMLHttpRequest').replace('ue(2,100,0,32768)','ue(2,100,0,32769)')
.replace('events.push({type:', 'events.push({phone:ev.get_type()===7?Pointer_stringify(ptr+28):"",type:');
const ctx={ArrayBuffer,Module:{getPreloadedPackage:()=>new Uint8Array(fs.readFileSync(__dirname+'/js/espeakng.worker.data')).buffer},location:{pathname:'/'},console,require,process,__dirname, setTimeout,clearTimeout,global:null};ctx.global=ctx;vm.createContext(ctx);vm.runInContext(src,ctx);
const t=new ctx.eSpeakNGWorker();
function say(text,language,rate=150,pitch=50){
  t.set_voice(language); t.set_rate(rate);t.set_pitch(pitch);
  let data=[],ph=[];
  t.synthesize(text,(s,ev)=>{for(let i=0;i<s.length;i+=2)data.push(s[i]);ph.push(...ev.filter(e=>e.type==='phoneme').map(e=>[e.audio_position,e.phone]))});
  return {data,ph};
}
module.exports=say;
if(require.main===module){
console.log(t.list_voices().filter(v=>/hindi|english/i.test(v.name)));
for(let [txt,lang] of [['moon five mama','en-us'],['मेरा नाम गीता है','hi']]){let x=say(txt,lang);console.log(lang,x.data.length,x.ph)}}
