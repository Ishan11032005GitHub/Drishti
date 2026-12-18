/* Streaming acoustic model. All times are seconds on the AudioContext timeline.
 * Only the classifier input is resampled. The playback buffer is never changed. */
(function(root) {
  "use strict";
  const node = typeof module === "object" && module.exports;
  const model = node ? require("./speech-weights") : root.DrishtiWeights;
  // Aperture, spread (-1 pursed), upper teeth, lip seal, lower-lip bite, tongue.
  // Visually equivalent phones share a target, including aspirated Hindi stops.
  const poses = {
    REST:[0,0,0,0,0,0], MBP:[0,0,0,1,0,0], FV:[.14,.2,1,0,1,0],
    TH:[.23,.21,.68,0,0,1], TD:[.16,.1,.42,0,0,.5], KG:[.34,0,.09,0,0,0],
    SH:[.24,-.5,.36,0,0,0], SZ:[.13,.44,.72,0,0,0], NL:[.28,.2,.24,0,0,.68],
    R:[.3,-.28,.08,0,0,.22], AA:[.82,.08,.05,0,0,0], EH:[.51,.46,.22,0,0,0],
    EE:[.29,.95,.45,0,0,0], OH:[.59,-.8,0,0,0,0], OO:[.32,-1,0,0,0,0],
    AH:[.44,.03,.08,0,0,0]
  };
  const clamp = (x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x));
  const vector = (n,fn)=>Float32Array.from({length:n},(_,i)=>fn(i));
  const hann = vector(320,i=>.5-.5*Math.cos(2*Math.PI*i/319));
  const cos = vector(256,i=>Math.cos(Math.PI*i/256));
  const sin = vector(256,i=>-Math.sin(Math.PI*i/256));
  const reverse = vector(320,i=>{
    let j=0;
    for(let b=0;b<9;b++,i>>=1) j=(j<<1)|(i&1);
    return j;
  });
  const edges = vector(30,i=>700*(Math.pow(1+7500/700,i/29)-1));
  const bands = Array.from({length:28},(_,i)=>{
    const bins=[];
    for(let j=1;j<=240;j++){
      const f=j*16000/512;
      const weight=Math.min((f-edges[i])/(edges[i+1]-edges[i]),(edges[i+2]-f)/(edges[i+2]-edges[i+1]));
      if(weight>0)bins.push({j,weight});
    }
    return bins;
  });

  function classifier(){
    if(!model || model.classes.join()!==Object.keys(poses).join()) throw Error("Missing or incompatible speech model");
    const input=new Float32Array(model.offsets.length*29);
    let width=input.length;
    const layers=model.layers.map(({bias,scale,data})=>{
      const bytes=atob(data), w=new Float32Array(bytes.length);
      if(bytes.length!==width*bias.length || scale.length!==bias.length)throw Error("Invalid speech weights");
      for(let i=0;i<w.length;i++)w[i]=(bytes.charCodeAt(i)<<24>>24)*scale[Math.floor(i/width)];
      width=bias.length;
      return {w,bias,out:new Float32Array(width)};
    });
    if(width!==model.classes.length)throw Error("Invalid speech output");
    const re=new Float32Array(512), im=new Float32Array(512);
    function extract(pcm,start){
      re.fill(0);im.fill(0);
      let power=0;
      for(let i=0;i<320;i++){
        const v=pcm[start+i]||0;
        power+=v*v; re[reverse[i]]=v*hann[i];
      }
      // 512 point radix-2 FFT, 20 ms Hann window, 10 ms stride.
      for(let half=1;half<512;half*=2){
        for(let a=0;a<512;a+=2*half)for(let k=0;k<half;k++){
          const i=a+k, j=i+half, p=k*256/half;
          const x=re[j]*cos[p]-im[j]*sin[p], y=im[j]*cos[p]+re[j]*sin[p];
          re[j]=re[i]-x; im[j]=im[i]-y; re[i]+=x; im[i]+=y;
        }
      }
      for(let i=0;i<=240;i++)re[i]=re[i]*re[i]+im[i]*im[i];
      let sum=0, mean=0;
      const x=new Float32Array(29);
      for(let i=0;i<28;i++){
        for(const bin of bands[i])x[i]+=re[bin.j]*bin.weight;
        sum+=x[i];
      }
      for(let i=0;i<28;i++)mean+=(x[i]=Math.log(x[i]+sum/28*1e-5+1e-10))/28;
      for(let i=0;i<28;i++)x[i]-=mean;
      x[28]=Math.log(power/320+1e-10);
      for(let i=0;i<29;i++)x[i]=clamp((x[i]-model.mean[i])/model.std[i],-4,4);
      return {x,rms:Math.sqrt(power/320)};
    }
    function infer(frames,i){
      model.offsets.forEach((offset,k)=>input.set(frames[clamp(i+offset,0,frames.length-1)].x,k*29));
      let x=input;
      for(const {w,bias,out} of layers){
        let p=0;
        for(let j=0;j<out.length;j++){
          let y=bias[j];
          for(let k=0;k<x.length;k++)y+=w[p++]*x[k];
          out[j]=out.length===width?y:Math.max(0,y);
        }
        x=out;
      }
      const max=Math.max(...x);
      let sum=0;
      for(let j=0;j<x.length;j++)sum+=(x[j]=Math.exp(x[j]-max));
      return vector(x.length,j=>x[j]/sum);
    }
    return {extract,infer};
  }

  // Fractional-delay low-pass filters. Preserve phase across packet boundaries.
  function kernel(rate,phase){
    const fc=16000/rate;
    const k=vector(21,i=>{
      const t=i-10-phase, a=Math.PI*fc*t;
      return (a?Math.sin(a)/a:1)*(.5+.5*Math.cos(Math.PI*t/11));
    });
    const sum=k.reduce((a,b)=>a+b);
    return k.map(x=>x/sum);
  }

  function create(){
    const net=classifier(), q=[];
    let segment=null, head=0, serial=0;
    function process(final){
      const s=segment;
      // Keep only the filter history and the overlapping analysis windows.
      while(s.out*s.rate/16000 < s.count-(final?0:10)){
        const n=s.out++*s.rate, a=Math.floor(n/16000), phase=n%16000;
        let value=0;
        if(s.rate===16000)value=s.raw[a-s.base];
        else {
          let k=s.filters.get(phase);
          if(!k){k=kernel(s.rate,phase/16000);s.filters.set(phase,k);}
          for(let j=0;j<21;j++)value+=k[j]*(s.raw[a-s.base-10+j]||0);
        }
        s.pcm.push(value);
      }
      const skip=Math.max(0,Math.floor(s.out*s.rate/16000)-10-s.base);
      s.raw.splice(0,skip);s.base+=skip;
      let start=0;
      while(final?s.idx*.01<s.count/s.rate-1e-8:start+320<=s.pcm.length){
        const frame=net.extract(s.pcm,start);
        const t=s.at+s.idx++*.01;
        s.env+=(frame.rms-s.env)*(frame.rms>s.env?.78:.33);
        s.active=s.env>(s.active?.0016:.003);
        s.features.push({...frame,t,active:s.active});
        start+=160;
      }
      s.pcm.splice(0,start);
      const stop=s.features.length-(final?0:6);
      for(;s.next<stop;s.next++){
        const frame=s.features[s.next], p=net.infer(s.features,s.next);
        // Energy only vetoes silence. Never infer jaw position from loudness.
        if(!frame.active || frame.rms<.0004){p.fill(0);p[0]=1;}
        const id=p.indexOf(Math.max(...p));
        q.push({t:frame.t,end:Math.min(s.end,frame.t+.01),group:s.group,p,label:model.classes[id]});
      }
      const drop=Math.max(0,s.next-6);
      s.features.splice(0,drop);s.next-=drop;
    }
    function finish(){
      if(segment){process(true);segment=null;}
    }
    function push(samples,at,rate){
      if(!samples.length)return;
      if(!segment || segment.rate!==rate || Math.abs(segment.end-at)>.5/rate){
        finish();
        segment={at,rate,group:++serial,count:0,base:0,out:0,idx:0,next:0,filters:new Map(),
          raw:[],pcm:Array(80).fill(0),features:[],active:false,env:0};
      }
      const s=segment;
      for(let i=0;i<samples.length;i++)s.raw.push(samples[i]);
      s.count+=samples.length; s.end=s.at+s.count/rate;
      process(false);
    }
    function sample(t){
      // On underrun use the actual short tail with padded context. Never
      // predict across a playback gap or borrow frames from another turn.
      if(segment && t>=segment.at && t>=segment.at+(segment.idx-6)*.01)finish();
      while(head<q.length && q[head].end<t-.09)head++;
      if(head>128){q.splice(0,head);head=0;}
      let i=head;
      while(i<q.length && q[i].end<=t+1e-9)i++;
      if(!q[i] || q[i].t>t+1e-9)return null;
      return blend(q,i,t);
    }
    function reset(){segment=null;head=0;q.length=0;}
    return {push,finish,sample,reset,q};
  }
  // Continuous time-domain kernels, evaluated at the output clock, so neither
  // RAF frequency nor network packetization controls the gesture duration.
  function blend(q,i,t){
    const result=new Float32Array(6);
    let weight=0, seal=0, bite=0, jaw=0, jawWeight=0;
    for(let j=Math.max(0,i-8);j<=Math.min(q.length-1,i+9);j++){
      const frame=q[j];
      if(frame.group!==q[i].group)continue;
      const ms=((frame.t+frame.end)/2-t)*1000;
      const co=Math.exp(-.5*(ms/(ms>0?34:27))**2);
      // More preparation to open, faster release into a consonant.
      const aperture=Math.exp(-.5*(ms/(ms>0?25:18))**2);
      weight+=co; jawWeight+=aperture;
      for(let k=1;k<frame.p.length;k++){
        const a=poses[model.classes[k]], p=frame.p[k];
        jaw+=a[0]*p*aperture;
        for(let h=1;h<6;h++)result[h]+=a[h]*p*co;
      }
      const contact=Math.exp(-.5*(ms/18)**2);
      seal+=contact*frame.p[1];bite+=contact*frame.p[2];
    }
    const curve=x=>{x=clamp(x);return x*x*(3-2*x);};
    const close=curve(seal/2.85), lip=curve(bite/3.25)*(1-close);
    return {label:q[i].label,t:q[i].t,end:q[i].end,
      o:((jaw/jawWeight)*(1-lip)+.14*lip)*(1-close),
      w:result[1]/weight*(1-.84*close), f:Math.max(lip,result[2]/weight)*(1-close),
      seal:close,bite:lip,tongue:result[5]/weight*(1-close)};
  }
  const api={create,poses};
  if(node)module.exports=api;else root.DrishtiSpeech=api;
})(globalThis);
