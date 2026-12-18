// Self-contained browser replay. The mock replaces the network and microphone only.
const {id,packets,metadata,before}=window.replay;
let ac, origin, ws, lastPose=null, submitted=0, startTime=0, frames=0, presented=null;
const Audio=window.AudioContext;
window.AudioContext=function(){
  ac=new Audio();
  const orig=ac.createBufferSource.bind(ac);
  ac.createBufferSource=function(){
    const src=orig(), start=src.start.bind(src);
    src.start=function(t,...args){
      if(src.buffer && src.buffer.sampleRate===24000 && src.buffer.numberOfChannels===1){
        if(origin===undefined)origin=t;
        console.error('BUFFER',t,src.buffer.duration,ac.currentTime);
      }
      return start(t,...args);
    };
    return src;
  };
  return ac;
};
Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>ac.createMediaStreamDestination().stream}});
window.WebSocket=class {
  constructor(){ws=this;this.readyState=1;setTimeout(()=>{this.onopen();this.emit({setupComplete:{}});startWhenReady()},100)}
  send(){}
  close(){this.readyState=3}
  emit(data){this.onmessage({data:JSON.stringify(data)})}
};
AbortSignal.timeout=AbortSignal.timeout||(()=>new AbortController().signal);
window.fetch=async url=>({ok:true,json:async()=>metadata[url.split('?')[0]]||{token:"fixture",model:"models/test",astrologers:[]}});
const face=DrishtiFace, original=face.viseme;
face.viseme=(o,w,f,p)=>{lastPose=[o,w,f,p&&p.label,p&&p.seal,p&&p.bite];original(o,w,f,p)};
const draw=CanvasRenderingContext2D.prototype.drawImage;
CanvasRenderingContext2D.prototype.drawImage=function(...args){
  const out=draw.apply(this,args);
  if(this.canvas.className==='avp-canvas' && args.length===5 && origin!==undefined){
    frames++;
    presented=[frames,DrishtiLive._test.heardClock(ac)-origin,lastPose,performance.now()-startTime];
  }
  return out;
};
const capture=document.createElement('canvas'); capture.width=capture.height=512;
const cc=capture.getContext('2d');
const images=[];
let initial;
function startWhenReady(){
  const host=document.querySelector('.avp');
  if(host.dataset.portraitRenderer!=='atlas-active'){setTimeout(startWhenReady,50);return;}
  startTime=performance.now();
  let i=0;
  function feed(){
    ws.emit({serverContent:{modelTurn:{parts:[{inlineData:{mimeType:"audio/pcm;rate=24000",data:packets[i++]}}]}}});
    if(i<packets.length)setTimeout(feed,Math.max(0,startTime+100*i-performance.now()));
    else ws.emit({serverContent:{turnComplete:true}});
  }
  feed();
  function snapshot(){
    const heard=DrishtiLive._test.heardClock(ac)-origin;
    if(presented && heard>=submitted/30){
      cc.drawImage(host.querySelector('canvas'),0,0,512,512);
      if(!initial)initial=cc.getImageData(0,0,512,512);
      // Only the 256px atlas tile is repainted. Retain that entire area
      // losslessly and defer JPEG encoding until after the call.
      images.push([JSON.stringify([heard,...presented]),cc.getImageData(92,68,330,330)]);
      submitted=Math.floor(heard*30)+1;
    }
    if(heard<packets.length/10+.18)requestAnimationFrame(snapshot);
    else {console.error('DONE',frames,ac.sampleRate,ac.baseLatency,host.dataset.portraitRenderer);DrishtiLive.end();cc.putImageData(initial,0,0);
      for(const [info,img] of images){
        cc.putImageData(img,92,68);
        console.error('JPEG',info,capture.toDataURL('image/jpeg',.94).split(',')[1]);
      }
      console.error('SAVED')}
  }
  requestAnimationFrame(snapshot);
}
DrishtiLive.init({mode:'vedic'});
DrishtiLive.start({video:true,persona:{id,name:id==='dev'?'Acharya Dev':'Gauri',gender:id==='dev'?'male':'female'},faceHtml:'<div class="avp"><img src="faces/'+id+'.webp"></div>'});
if(before)DrishtiFace.mount(document.querySelector('.avp'),id);
setTimeout(()=>console.error('STATUS',document.querySelector('#lvErr').textContent,document.querySelector('.avp').dataset.portraitRenderer,document.querySelector('.avp').dataset.portraitError),1700);
