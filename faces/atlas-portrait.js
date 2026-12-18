/* Precomputed neural portrait renderer. No per-frame model inference, pixel
 * deformation, audio access, or voice generation. Uses existing visual signals. */
(function(root){
  "use strict";
  const SIZE=256, MOODS=["neutral","warm","bright","concerned","serious","curious"], COLS=7;
  const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,Number.isFinite(+v)?+v:0));
  const transition=(current,target,dt,ms)=>current+(target-current)*(1-Math.exp(-dt/ms));
  function mouthWeights(open,wide,teeth){
    const o=clamp(open),w=clamp(wide,-1,1),t=clamp(teeth);
    const generic=Math.min(1,Math.abs(w)*(1-t)+t);
    const base=1-generic, special=Math.abs(w)*(1-t);
    const s=clamp(o/.38), b=clamp((o-.38)/(.9-.38)),v=clamp(o/.75),f=clamp(o/.55);
    const r=[base*(1-s)+special*(1-v)+t*(1-f),base*s*(1-b),base*b,0,0,t*f];
    r[w>=0?3:4]=special*v;
    return r;
  }
  function targetMood(mood,emotion){
    if(mood==="thinking")return "serious";
    return mood==="speaking"&&MOODS.includes(emotion)?emotion:"neutral";
  }
  function weightsAt(moodWeights,mouth){
    const layers=[];
    for(let row=0;row<MOODS.length;row++)for(let col=0;col<6;col++){
      const weight=moodWeights[row]*mouth[col];
      if(weight>.003)layers.push({row,col,weight});
    }
    return layers;
  }
  function validMeta(meta,img,id){
    return meta?.version===1&&meta.id===id&&meta.width===img.naturalWidth&&meta.height===img.naturalHeight&&meta.tile===SIZE&&meta.columns===COLS&&JSON.stringify(meta.moods)===JSON.stringify(MOODS)&&
      [meta.crop?.x,meta.crop?.y,meta.crop?.side].every(Number.isFinite)&&meta.crop.x>=0&&meta.crop.y>=0&&meta.crop.side>0&&meta.crop.x+meta.crop.side<=meta.width+.001&&meta.crop.y+meta.crop.side<=meta.height+.001;
  }
  function install(win){
    if(!win.DrishtiFace||["legacy","neural"].includes(new URLSearchParams(win.location.search).get("portrait")))return;
    const original=win.DrishtiLegacyFace || win.DrishtiFace;
    let current=null,serial=0,fallback=false;
    const state={mood:"listening",emotion:"neutral",open:0,wide:0,teeth:0};
    function stop(){
      serial++;if(current)current();current=null;fallback=false;
      Object.assign(state,{mood:"listening",emotion:"neutral",open:0,wide:0,teeth:0});
      original.stop();
    }
    async function mount(host,id){
      stop();if(!host)return;
      const img=host.querySelector("img");if(!img)return;
      const savedVisibility=img.style.visibility,token=serial;
      let raf,canvas,dead=false,watchdog,heartbeat=win.performance.now();
      function dispose(){
        if(dead)return;dead=true;win.cancelAnimationFrame(raf);if(watchdog)win.clearInterval(watchdog);
        if(canvas)canvas.remove();img.style.visibility=savedVisibility;
        delete host.dataset.portraitFrameMs;
        if(host.dataset.portraitRenderer!=="atlas-fallback")delete host.dataset.portraitRenderer;
      }
      current=dispose;host.dataset.portraitRenderer="atlas-loading";delete host.dataset.portraitError;
      const alive=()=>!dead&&serial===token&&host.isConnected;
      function fail(error){
        if(!alive())return;
        host.dataset.portraitRenderer="atlas-fallback";
        host.dataset.portraitError=String(error).slice(0,200);
        console.warn("[portrait atlas] restoring animated fallback",error);
        dispose();fallback=true;
        Promise.resolve().then(()=>{if(serial===token&&fallback)return original.mount(host,id);}).then(()=>{
          if(serial!==token||!fallback)return;
          original.mood(state.mood);original.emotion(state.emotion);
          original.viseme(state.open,state.wide,state.teeth);
        }).catch(e=>{if(serial===token)console.warn("[portrait fallback]",e);});
      }
      if(win.setInterval)watchdog=win.setInterval(()=>{if(!alive()){dispose();return;}if(win.document.hidden){heartbeat=win.performance.now();return;}const limit=host.dataset.portraitRenderer==='atlas-loading'?12000:3000;if(win.performance.now()-heartbeat>limit)fail('Portrait renderer heartbeat timed out');},1000);
      try{
        if(!["dev","gauri"].includes(id))throw Error("No atlas for this portrait");
        const atlas=new win.Image();atlas.src="faces/atlas/"+id+".webp?v=1";
        const results=await Promise.all([win.fetch("faces/atlas/"+id+".json?v=1"),win.fetch("faces/landmarks.json"),atlas.decode(),img.decode()]);
        if(!alive())return;
        if(!results[0].ok||!results[1].ok)throw Error("Atlas metadata unavailable");
        const [meta,landmarks]=await Promise.all([results[0].json(),results[1].json()]);
        if(!alive())return;
        if(!validMeta(meta,img,id)||atlas.naturalWidth!==SIZE*COLS||atlas.naturalHeight!==SIZE*MOODS.length||!landmarks[id])throw Error("Invalid portrait atlas");
        const {x,y,side}=meta.crop;
        function surface(w,h){const c=win.document.createElement("canvas");c.width=w;c.height=h;return c;}
        canvas=surface(meta.width,meta.height);canvas.className="avp-canvas";canvas.setAttribute("aria-hidden","true");
        const ctx=canvas.getContext("2d"),blend=surface(SIZE,SIZE),bc=blend.getContext("2d");
        const eyes=surface(SIZE,SIZE),ec=eyes.getContext("2d"),mask=surface(SIZE,SIZE),mc=mask.getContext("2d");
        const eyeMask=surface(SIZE,SIZE),em=eyeMask.getContext("2d");
        const alpha=mc.createImageData(SIZE,SIZE);
        for(let py=0;py<SIZE;py++)for(let px=0;px<SIZE;px++){
          const edge=Math.min(px,py,SIZE-1-px,SIZE-1-py);
          alpha.data[(py*SIZE+px)*4+3]=Math.round(255*clamp(edge/28));
        }
        mc.putImageData(alpha,0,0);
        // Feather ONLY the eyes of generated blink poses into the current mouth pose.
        const lm=landmarks[id],eyeAlpha=em.createImageData(SIZE,SIZE);
        for(let py=0;py<SIZE;py++)for(let px=0;px<SIZE;px++){
          let value=0;
          for(const eye of lm.eyes){
            const cx=(eye.cx*meta.width-x)/side*SIZE,cy=(eye.cy*meta.height-y)/side*SIZE;
            const rx=eye.hw*meta.width/side*SIZE*1.85,ry=rx*.72;
            const dist=Math.hypot((px-cx)/rx,(py-cy)/ry);
            value=Math.max(value,clamp((1-dist)/.35));
          }
          eyeAlpha.data[(py*SIZE+px)*4+3]=Math.round(value*255);
        }
        em.putImageData(eyeAlpha,0,0);
        function tile(c,row,col){c.drawImage(atlas,col*SIZE,row*SIZE,SIZE,SIZE,0,0,SIZE,SIZE);}
        function blendLayers(c,layers){
          c.clearRect(0,0,SIZE,SIZE);let total=0;
          for(const layer of layers){total+=layer.weight;c.globalAlpha=layer.weight/total;tile(c,layer.row,layer.col);}
          c.globalAlpha=1;
        }
        const smooth={open:0,wide:0,teeth:0}, moodWeights=[1,0,0,0,0,0];
        let last=0,nextBlink=win.performance.now()+2500,blinkStart=0;
        ctx.drawImage(img,0,0);host.insertBefore(canvas,img);img.style.visibility="hidden";heartbeat=win.performance.now();
        function frame(now){
          if(!alive()){dispose();return;}
          try {
          heartbeat=win.performance.now();
          const started=heartbeat,dt=last?Math.min(100,now-last):16;last=now;
          // Calm rapid mouth-shape changes without slowing the spoken audio.
          // Retain the original fast settling at silence and interruptions.
          const silent=state.open<.015&&Math.abs(state.wide)<.015&&state.teeth<.015;
          for(const k of ["open","wide","teeth"])smooth[k]=transition(smooth[k],state[k],dt,silent?(k==="open"?32:45):(k==="open"?60:85));
          const target=MOODS.indexOf(targetMood(state.mood,state.emotion));
          for(let i=0;i<MOODS.length;i++)moodWeights[i]=transition(moodWeights[i],i===target?1:0,dt,180);
          const layers=weightsAt(moodWeights,mouthWeights(smooth.open,smooth.wide,smooth.teeth));
          blendLayers(bc,layers);
          if(now>=nextBlink&&!blinkStart)blinkStart=now;
          if(blinkStart){
            const t=(now-blinkStart)/180;
            if(t>=1){blinkStart=0;nextBlink=now+2600+Math.random()*3300;}
            else{
              blendLayers(ec,moodWeights.map((weight,row)=>({row,col:6,weight})).filter(l=>l.weight>.003));
              ec.globalCompositeOperation="destination-in";ec.drawImage(eyeMask,0,0);ec.globalCompositeOperation="source-over";
              bc.globalAlpha=Math.sin(Math.PI*t);bc.drawImage(eyes,0,0);bc.globalAlpha=1;
            }
          }
          bc.globalCompositeOperation="destination-in";bc.drawImage(mask,0,0);bc.globalCompositeOperation="source-over";
          ctx.clearRect(x,y,side,side);ctx.drawImage(img,x,y,side,side,x,y,side,side);ctx.drawImage(blend,x,y,side,side);
          host.dataset.portraitRenderer="atlas-active";host.dataset.portraitFrameMs=String(Math.round(win.performance.now()-started));
          raf=win.requestAnimationFrame(frame);
          }catch(error){fail(error.message||String(error));}
        }
        raf=win.requestAnimationFrame(frame);
      }catch(error){fail(error.message||String(error));}
    }
    win.DrishtiFace={...original,mount,stop,mood:m=>{state.mood=m;if(fallback)original.mood(m);},emotion:m=>{state.emotion=m;if(fallback)original.emotion(m);},
      level:x=>{state.open=clamp((x-.04)*1.7);state.wide=state.teeth=0;if(fallback)original.level(x);},
      viseme:(o,w,f)=>{state.open=clamp(o);state.wide=clamp(w,-1,1);state.teeth=clamp(f);if(fallback)original.viseme(o,w,f);},
      _lips:(w,f)=>{state.wide=clamp(w,-1,1);state.teeth=clamp(f);},_pose:o=>{state.open=clamp(o);},_expr:()=>{}};
  }
  if(typeof module==="object"&&module.exports)module.exports={mouthWeights,targetMood,weightsAt,transition,validMeta,install};
  else install(root);
})(typeof window==="undefined"?globalThis:window);
