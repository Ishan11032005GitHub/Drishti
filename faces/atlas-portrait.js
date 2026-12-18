/* Precomputed neural portrait renderer. No audio access or voice generation.
 * Locally articulate the atlas using timestamped phoneme-group controls. Uses existing visual signals. */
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
  // Pack neutral row, open pose (column 2), rectangle 112x88 at (72,128).
  // Kept inline so a failed atlas or metadata request cannot disable speech.
  const rescue={
    "dev": {
        "x": 0.3674196420523432,
        "y": 0.444745102592679,
        "scale": 0.002320184963351016,
        "webp": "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"
    },
    "gauri": {
        "x": 0.36556559977474534,
        "y": 0.458236445868746,
        "scale": 0.002372042861165262,
        "webp": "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"
    }
};
  function speechLayer(win,host,img,id){
    const pose=rescue[id];
    if(!pose||!host.appendChild)return null;
    const layer=win.document.createElement("span"), transform=img.style.transform;
    layer.setAttribute("aria-hidden","true");
    const mask="radial-gradient(ellipse,black 42%,transparent 98%)";
    Object.assign(layer.style,{position:"absolute",pointerEvents:"none",opacity:"0",
      background:"url(data:image/webp;base64,"+pose.webp+") center/100% 100% no-repeat",
      maskImage:mask,webkitMaskImage:mask});
    // Match the portrait's object-fit:cover and object-position:50% 22%.
    function resize(){
      const w=host.clientWidth,h=host.clientHeight,d=Math.max(w,h);
      Object.assign(layer.style,{left:((w-d)*.5+d*pose.x)+"px",top:((h-d)*.22+d*pose.y)+"px",
        width:d*pose.scale*112+"px",height:d*pose.scale*88+"px"});
    }
    const observer=win.ResizeObserver&&new win.ResizeObserver(resize);
    observer?.observe(host);resize();
    img.style.transform="none";host.appendChild(layer);
    return {
      update(open){
        layer.style.transition=open>.015?"opacity 70ms linear":"opacity 40ms linear";
        layer.style.opacity=String(clamp(open/.7));
      },
      remove(){observer?.disconnect();layer.remove();img.style.transform=transform;}
    };
  }
  // The six atlas poses alone have nearly identical widths. Deform only the
  // lip region of the current expression. Bilinear sampling, feathered at the
  // cheeks, keeps the rest of the face and the beard anchored.
  function lipSurface(context,detail,meta,mouth){
    const scale=SIZE/meta.crop.side;
    const cx=Math.round((mouth.cx*meta.width-meta.crop.x)*scale);
    const cy=Math.round((mouth.lipY*meta.height-meta.crop.y)*scale);
    const r=mouth.halfW*meta.width*scale;
    const W=128,H=104,left=cx-W/2,top=cy-32;
    // Clip the offscreen draws to the sampled rectangle.
    detail.rect?.(left,top,W,H);
    detail.clip?.();
    const out=context.createImageData(W,H);
    const dev=meta.id==="dev";
    const points=[];
    for(let j=1;j<H-1;j++)for(let i=1;i<W-1;i++){
      const x=i-W/2,y=j-32;
      const d=(x/(r*1.65))**2+(y/(r*1.04))**2;
      // Use the faster texture only around the lips. Move the chin and
      // lower cheeks on the slower jaw arc, fading out before the neck.
      const jawArc=clamp(1-(x/(r*1.88))**2)*clamp(y/22)*clamp((H-j-2)/22);
      if(d>=1 && !jawArc)continue;
      const a=clamp((1-d)/.70);
      points.push({x,y,i,j,jawArc,fall:a*a*(3-2*a),shade:1-.11*Math.cos(x*1.17)**12});
    }
    return function paint(p){
      if(!p || Math.max(p.o,Math.abs(p.w),p.seal,p.bite,p.tongue,p.jaw)<.005)return;
      const base=context.getImageData(left,top,W,H).data;
      const src=detail.getImageData(left,top,W,H).data;
      const dst=out.data;
      const round=Math.max(0,-p.w),spread=Math.max(0,p.w);
      const width=1-.204*round+.102*spread-.027*p.seal;
      const height=1+.185*round+.16*p.jaw-.075*spread-.12*p.seal;
      const aperture=r*(.43+.34*spread-.16*round+.17*p.o);
      const contact=Math.min(p.bite,p.f);
      const gap=(dev?10:10.5)*p.o+2.5*contact+.9*p.tongue+1.85*round*clamp(p.o*3);
      const enamel=Math.max(p.f,.12*p.o,.68*spread)*(1-p.seal);
      dst.set(base);
      for(const {x,y,i,j,fall,shade,jawArc} of points){
        const u=i+x*(1/width-1)*fall;
        const v=j+((y+1)*(1/height-1)+contact*.75)*fall;
        const restY=j-jawArc*p.jaw*(dev?4.1:4.6);
        const row=Math.floor(restY), frac=restY-row;
        const origin=(row*W+i)*4;
        const ix=Math.floor(u),iy=Math.floor(v), dx=u-ix,dy=v-iy;
        const k=(iy*W+ix)*4, b=(j*W+i)*4;
        for(let c=0;c<3;c++){
          const line=src[k+c]*(1-dx)+src[k+4+c]*dx;
          const below=src[k+W*4+c]*(1-dx)+src[k+W*4+4+c]*dx;
          const skin=base[origin+c]*(1-frac)+base[origin+W*4+c]*frac;
          dst[b+c]=skin+(line+(below-line)*dy-skin)*fall;
        }
        // Feather the occlusion inside the vermilion border. Raise the
        // lower lip into the upper incisors for /f,v/ without opening the jaw.
        const h=x/aperture;
        if(Math.abs(h)>=1 || gap<.25)continue;
        const arc=1-h*h, edge=(dev?-1:0)-.36*gap-.75*contact-.8*h*h;
        const depth=y-edge, bottom=gap*arc;
        const mask=clamp(depth+.5)*clamp(bottom-depth+.5)*clamp(arc*3);
        if(mask<=0)continue;
        const tooth=clamp((1.1+3.5*enamel)*arc-depth+.4)*enamel;
        const tongue=clamp(depth-bottom*.45)*p.tongue;
        const light=(dev?150:174)*(1-.35*h*h)*shade;
        const cavity=dev?27:36;
        const alpha=mask*clamp(.52+.42*enamel+.26*tongue+.15*round);
        const red=cavity+18+75*tongue,green=cavity-6+25*tongue,blue=cavity-6+27*tongue;
        dst[b]+=alpha*(red+(light-red)*tooth-dst[b]);
        dst[b+1]+=alpha*(green+(light*.91-green)*tooth-dst[b+1]);
        dst[b+2]+=alpha*(blue+(light*.79-blue)*tooth-dst[b+2]);
      }
      context.putImageData(out,left,top);
    };
  }
  function install(win){
    if(["legacy","neural"].includes(new URLSearchParams(win.location.search).get("portrait")))return;
    const original=win.DrishtiLegacyFace || win.DrishtiFace || {stop(){},preload(){}};
    let current=null,serial=0,backup=null,beforePaint=null;
    const state={mood:"listening",emotion:"neutral",open:0,wide:0,teeth:0,pose:null};
    function stop(){
      serial++;beforePaint=null;backup?.remove();backup=null;if(current)current();current=null;
      Object.assign(state,{mood:"listening",emotion:"neutral",open:0,wide:0,teeth:0,pose:null});
      original.stop();
    }
    async function mount(host,id){
      stop();if(!host)return;
      const img=host.querySelector("img");if(!img)return;
      const savedVisibility=img.style.visibility,token=serial;
      let retry,failures=0,release=null,assets=null;
      const connected=()=>serial===token&&host.isConnected;
      current=()=>{
        if(retry!=null)win.clearTimeout(retry);
        release?.();
        delete host.dataset.portraitRenderer;
        delete host.dataset.portraitError;
      };
      async function attempt(){
        if(!connected())return;
        let raf,canvas,dead=false,watchdog,heartbeat=win.performance.now(),presented=false;
        const abort=win.AbortController&&new win.AbortController();
        function dispose(){
          if(dead)return;
          dead=true;
          abort?.abort();
          win.cancelAnimationFrame(raf);
          if(watchdog!=null)win.clearInterval(watchdog);
          canvas?.remove();
          img.style.visibility=savedVisibility;
          delete host.dataset.portraitFrameMs;
        }
        release=dispose;
        if(!backup)host.dataset.portraitRenderer=failures?"atlas-retrying":"atlas-loading";
        const alive=()=>!dead&&connected();
        function fail(error){
          if(!alive())return;
          dispose();
          release=null;
          host.dataset.portraitError=String(error).slice(0,200);
          failures++;
          // Rebuild twice before degrading. Keep the backup visible during
          // background recovery until a full replacement frame has drawn.
          if(failures>=3&&!backup){
            backup=speechLayer(win,host,img,id);
            if(backup){
              backup.update(state.open);
              host.dataset.portraitRenderer="speech-layer";
            }
          }
          if(!backup)host.dataset.portraitRenderer="atlas-retrying";
          const delay=[100,350,3000,6000,12000][failures-1]??30000;
          retry=win.setTimeout(attempt,delay);
        }
        if(win.setInterval)watchdog=win.setInterval(()=>{
          if(!alive()){dispose();return;}
          const now=win.performance.now();
          if(win.document.hidden){heartbeat=now;return;}
          if(now-heartbeat>(presented?3000:4000))fail("Portrait renderer heartbeat timed out");
        },500);
        try{
          if(!assets){
            const atlas=new win.Image();
            const suffix=failures?"&retry="+Math.min(failures,3):"";
            atlas.src="faces/atlas/"+id+".webp?v=1"+suffix;
            async function json(url){
              const res=await win.fetch(url,{signal:abort?.signal,cache:failures?"reload":"default"});
              if(!res.ok)throw Error("Atlas metadata unavailable");
              return res.json();
            }
            const [meta,landmarks]=await Promise.all([json("faces/atlas/"+id+".json?v=1"),
              json("faces/landmarks.json"),atlas.decode(),img.decode()]);
            if(!alive())return;
            if(!validMeta(meta,img,id)||atlas.naturalWidth!==SIZE*COLS||atlas.naturalHeight!==SIZE*MOODS.length||!landmarks[id])throw Error("Invalid portrait atlas");
            assets={meta,landmarks,atlas};
          }
          const {meta,landmarks,atlas}=assets;
          const {x,y,side}=meta.crop;
          function surface(w,h){const c=win.document.createElement("canvas");c.width=w;c.height=h;return c;}
          canvas=surface(meta.width,meta.height);canvas.className="avp-canvas";canvas.setAttribute("aria-hidden","true");
          const ctx=canvas.getContext("2d"),blend=surface(SIZE,SIZE),bc=blend.getContext("2d",{willReadFrequently:true});
          const eyes=surface(SIZE,SIZE),ec=eyes.getContext("2d"),mask=surface(SIZE,SIZE),mc=mask.getContext("2d");
          const eyeMask=surface(SIZE,SIZE),em=eyeMask.getContext("2d");
          if(!ctx||!bc||!ec||!mc||!em)throw Error("Canvas 2D unavailable");
          for(const surface of [canvas,blend,eyes,mask,eyeMask]){
            surface.addEventListener?.("contextlost",()=>fail("Canvas context lost"));
          }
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
          // A mouth column also changes the sharpness of the entire neural
          // tile. Keep the expression stable and sample only its lip details.
          const patch=surface(SIZE,SIZE),detail=patch.getContext("2d",{willReadFrequently:true});
          patch.addEventListener?.("contextlost",()=>fail("Mouth canvas context lost"));
          if(!detail)throw Error("Mouth canvas unavailable");
          const articulate=lipSurface(bc,detail,meta,lm.mouth);
          const smooth={open:0,wide:0,teeth:0,pose:null}, moodWeights=[1,0,0,0,0,0];
          let frames=0,last=0,nextBlink=win.performance.now()+2500,blinkStart=0;
          ctx.drawImage(img,0,0);heartbeat=win.performance.now();
          function frame(now){
            if(!alive()){dispose();return;}
            try {
            heartbeat=win.performance.now();
            const started=heartbeat,dt=last?Math.min(100,now-last):16;last=now;
            // Pull this frame's gesture immediately before compositing. The
            // page's independent RAF may run after the portrait's callback.
            if(beforePaint)beforePaint();
            // Timed poses already carry attack, release and coarticulation.
            // Applying the old 60/85 ms filter again erases brief closures.
            const silent=state.open<.015&&Math.abs(state.wide)<.015&&state.teeth<.015;
            for(const k of ["open","wide","teeth"]){
              const tau=silent?(k==="open"?32:45):(k==="open"?60:85);
              smooth[k]=state.pose ? state[k] : transition(smooth[k],state[k],dt,tau);
            }
            if(state.pose)smooth.pose=state.pose;
            else if(smooth.pose){
              const fade=Math.exp(-dt/36), prev=smooth.pose;
              smooth.pose={o:smooth.open,w:smooth.wide,f:smooth.teeth,jaw:prev.jaw*Math.exp(-dt/62),seal:prev.seal*fade,
                bite:prev.bite*fade,tongue:prev.tongue*fade};
              if(!silent || Math.max(smooth.open,Math.abs(smooth.wide),smooth.teeth,prev.seal,prev.jaw)<.005)smooth.pose=null;
            }
            const target=MOODS.indexOf(targetMood(state.mood,state.emotion));
            for(let i=0;i<MOODS.length;i++)moodWeights[i]=transition(moodWeights[i],i===target?1:0,dt,180);
            const layers=weightsAt(moodWeights,mouthWeights(smooth.open,smooth.wide,smooth.teeth));
            if(smooth.pose){
              blendLayers(bc,weightsAt(moodWeights,[1,0,0,0,0,0]));
              blendLayers(detail,layers);
              articulate(smooth.pose);
            }else blendLayers(bc,layers);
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
            if(!presented){
              presented=true;delete host.dataset.portraitError;
              host.insertBefore(canvas,img);img.style.visibility="hidden";
              backup?.remove();backup=null;
            }
            if(++frames>=30)failures=0;
            host.dataset.portraitRenderer="atlas-active";host.dataset.portraitFrameMs=String(Math.round(win.performance.now()-started));
            raf=win.requestAnimationFrame(frame);
            }catch(error){fail(error.message||String(error));}
          }
          raf=win.requestAnimationFrame(frame);
        }catch(error){fail(error.message||String(error));}
      }
      return attempt();
    }
    win.DrishtiFace={...original,mount,stop,onBeforePaint:fn=>{beforePaint=fn;},mood:m=>{state.mood=m;},emotion:m=>{state.emotion=m;},
      level:x=>{state.open=clamp((x-.04)*1.7);state.wide=state.teeth=0;backup?.update(state.open);},
      viseme:(o,w,f,pose)=>{state.pose=pose||null;state.open=clamp(o);state.wide=clamp(w,-1,1);state.teeth=clamp(f);backup?.update(state.open);},
      _lips:(w,f)=>{state.wide=clamp(w,-1,1);state.teeth=clamp(f);},_pose:o=>{state.open=clamp(o);},_expr:()=>{}};
  }
  if(typeof module==="object"&&module.exports)module.exports={mouthWeights,targetMood,weightsAt,transition,validMeta,install};
  else install(root);
})(typeof window==="undefined"?globalThis:window);
