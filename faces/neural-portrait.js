/* Experimental LivePortrait-derived visual renderer. No audio, microphone, text,
 * consultation or API access. Loaded after talking-face.js; live neural inference is an explicit diagnostic mode. */
(function (root) {
  "use strict";
  const SIZE = 256;
  const clamp = (n, min = 0, max = 1) => Math.max(min, Math.min(max, Number.isFinite(+n) ? +n : 0));
  const axes = ["1x","1y","1z","2x","2y","2z","3y","5x","5y","5z","6y","6z","11x","11y","13y","14x","14y","15x","15y","16x","16y","17x","17y","17z","19x","19y","19z","20x","20y","20z"];
  const index = Object.fromEntries(axes.map((key, i) => [key, i]));

  // Landmarks are measured from the original fictional portraits. Avoid a
  // separate face detector (and its license); keep the original framing.
  function cropFor(lm, width, height) {
    if (!lm || !Array.isArray(lm.eyes) || lm.eyes.length !== 2 || !lm.mouth || width <= 0 || height <= 0) throw new Error("Missing portrait landmarks");
    const [a,b] = lm.eyes;
    const values = [a.cx,a.cy,b.cx,b.cy,lm.mouth.chin];
    if (!values.every(v => Number.isFinite(v) && v >= 0 && v <= 1)) throw new Error("Invalid portrait landmarks");
    const d = Math.hypot((b.cx-a.cx)*width,(b.cy-a.cy)*height);
    if (d < 12) throw new Error("Invalid eye spacing");
    const side = Math.min(width, height, Math.max(d*3.8, (lm.mouth.chin-(a.cy+b.cy)/2)*height*2.05));
    const cx = (a.cx+b.cx)*width/2;
    const cy = (a.cy+b.cy)*height/2+d*.57;
    return {x:clamp(cx-side/2,0,width-side), y:clamp(cy-side/2,0,height-side), side};
  }

  // Semantic controls are bounded latent keypoint deltas, not pixel warps.
  // This mapping is an initial tuning for the model's documented 30-axis contract.
  function controls(state, now) {
    const exp = new Float32Array(30);
    const add = (key, value) => { exp[index[key]] += value; };
    const speaking = state.mood === "speaking";
    const o = clamp(state.open), w = clamp(state.wide,-1,1), f = clamp(state.teeth);
    const emotion = speaking ? state.emotion : state.mood === "thinking" ? "serious" : "neutral";
    let smile = 0, brow = 0, squint = 0;
    if (emotion === "warm") { smile=.15; brow=.04; }
    else if (emotion === "bright") { smile=.25; brow=.08; squint=.05; }
    else if (emotion === "concerned") { smile=-.08; brow=.12; }
    else if (emotion === "serious") { brow=-.07; squint=.035; }
    else if (emotion === "curious") { brow=.16; }
    add("14y",-smile); add("17z",-smile*.35);
    add("2y",-brow); add("1x",-brow*.3);
    add("19y",o*.37); add("20y",-o*.25);
    add("17z",o*(w>=0 ? .08+w*.04 : w*.16));
    add("14y",-o*Math.max(0,w)*.18);
    add("20z",o*Math.max(0,-w)*.14);
    add("19z",f*.11); add("20y",-f*.06);
    const blinkPhase = now % 4200;
    const blink = blinkPhase < 180 ? Math.sin(blinkPhase/180*Math.PI) : 0;
    const close = Math.max(blink*.78, squint);
    add("11y", close); add("13y",-close*.65);
    add("15y", close); add("16y",-close*.65);
    for(let i=0;i<exp.length;i++) exp[i]=clamp(exp[i],-.9,.9);
    const pose = new Float32Array([.09*Math.sin(now/2300), .055*Math.sin(now/1600)+(state.mood==="thinking"?.06:0), .035*Math.sin(now/3100)]);
    return {exp,pose};
  }

  function install(win) {
    if (!win.DrishtiFace || new URLSearchParams(win.location.search).get("portrait") !== "neural") return;
    const original = win.DrishtiFace;
    win.DrishtiLegacyFace = original;
    let current = null, serial = 0;
    const state = {mood:"listening",emotion:"neutral",open:0,wide:0,teeth:0};
    function stop() {
      serial++;
      if (current) current.dispose();
      current = null;
      Object.assign(state,{mood:"listening",emotion:"neutral",open:0,wide:0,teeth:0});
      original.stop();
    }
    async function mount(host,id) {
      stop();
      if (!host) return;
      const token = serial;
      const img = host.querySelector("img");
      if (!img) return;
      host.dataset.portraitRenderer = "neural-loading";
      delete host.dataset.portraitError;
      const savedVisibility = img.style.visibility;
      let worker, canvas, timer, raf, dead = false;
      function dispose() {
        if (dead) return;
        dead = true;
        clearTimeout(timer);
        win.cancelAnimationFrame(raf);
        if (worker) worker.terminate();
        if (canvas) canvas.remove();
        img.style.visibility = savedVisibility;
        delete host.dataset.portraitFrameMs;
        delete host.dataset.portraitStage;
        if (host.dataset.portraitRenderer !== "neural-fallback") delete host.dataset.portraitRenderer;
      }
      current = {dispose};
      function alive() {return !dead && serial===token && host.isConnected;}
      function fail(error) {
        if (!alive()) {dispose(); return;}
        host.dataset.portraitRenderer = "neural-fallback";
        host.dataset.portraitError = String(error).slice(0,200);
        console.warn("[neural portrait] showing original still:", error);
        dispose();
      }
      try {
        if (!win.Worker || !win.isSecureContext) throw new Error("Secure browser worker required");
        if (!img.complete || !img.naturalWidth) await img.decode();
        if (!alive()) return;
        const response = await win.fetch("faces/landmarks.json");
        if (!response.ok) throw new Error("Landmarks unavailable");
        const landmarks = await response.json();
        if (!alive()) return;
        const crop = cropFor(landmarks[id],img.naturalWidth,img.naturalHeight);
        const input = win.document.createElement("canvas");
        input.width=input.height=SIZE;
        const ic=input.getContext("2d",{willReadFrequently:true});
        ic.drawImage(img,crop.x,crop.y,crop.side,crop.side,0,0,SIZE,SIZE);
        const pixels=ic.getImageData(0,0,SIZE,SIZE).data;
        const rgb = new Float32Array(SIZE*SIZE*3), plane=SIZE*SIZE;
        for(let i=0;i<plane;i++) for(let k=0;k<3;k++) rgb[k*plane+i]=pixels[i*4+k]/255;

        canvas=win.document.createElement("canvas");
        canvas.className="avp-canvas"; canvas.setAttribute("aria-hidden","true");
        canvas.width=img.naturalWidth; canvas.height=img.naturalHeight;
        canvas.style.visibility="hidden";
        const ctx=canvas.getContext("2d");
        const frame=win.document.createElement("canvas");
        frame.width=frame.height=SIZE;
        const fc=frame.getContext("2d");
        // A feathered edge keeps original background, clothes and hair intact.
        const mask=win.document.createElement("canvas");
        mask.width=mask.height=SIZE;
        const mc=mask.getContext("2d"), alpha=mc.createImageData(SIZE,SIZE);
        for(let y=0;y<SIZE;y++) for(let x=0;x<SIZE;x++){
          const edge=Math.min(x,y,SIZE-1-x,SIZE-1-y);
          alpha.data[(y*SIZE+x)*4+3]=Math.round(255*clamp(edge/28));
        }
        mc.putImageData(alpha,0,0);
        host.insertBefore(canvas,img);
        worker=new win.Worker("faces/neural-worker.js?v=2",{type:"module",name:"drishti-portrait"});
        let busy=true, ready=false, sent=0, next=0, frameBudget=20000;
        const smoothed={open:0,wide:0,teeth:0};
        let previous=0;
        function tick(now) {
          if (!alive()) {dispose();return;}
          if (!busy && ready && now>=next) {
            const elapsed=previous ? now-previous : 33;
            previous=now;
            for(const key of ["open","wide","teeth"]) {
              const tau=state[key]>smoothed[key]?12:18;
              smoothed[key]+=(state[key]-smoothed[key])*(1-Math.exp(-elapsed/tau));
            }
            const c=controls({...state,...smoothed},now);
            busy=true; sent=now; next=now+1000/30-1;
            worker.postMessage({type:"frame",pose:c.pose,exp:c.exp},[c.pose.buffer,c.exp.buffer]);
            clearTimeout(timer); timer=setTimeout(()=>fail("Model frame timed out"),frameBudget);
          }
          raf=win.requestAnimationFrame(tick);
        }
        worker.onmessage = event => {
          if (!alive()) return;
          try {
          const data=event.data;
          if (data.type==="error") {fail(data.message);return;}
          if (data.type==="stage") {
            host.dataset.portraitStage=data.stage; return;
          }
          const first=data.type==="ready";
          if ((!first && data.type!=="frame") || !(data.rgba instanceof Uint8ClampedArray) || data.rgba.length!==plane*4) {fail("Invalid model frame");return;}
          clearTimeout(timer);
          const elapsed=first ? data.warmupMs : win.performance.now()-sent;
          if (!first) frameBudget=Math.min(60000,Math.max(20000,elapsed*4));
          fc.putImageData(new win.ImageData(data.rgba,SIZE,SIZE),0,0);
          fc.globalCompositeOperation="destination-in";fc.drawImage(mask,0,0);fc.globalCompositeOperation="source-over";
          ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0);
          ctx.drawImage(frame,crop.x,crop.y,crop.side,crop.side);
          img.style.visibility="hidden";canvas.style.visibility="";
          host.dataset.portraitRenderer="neural-active";
          host.dataset.portraitFrameMs=String(Math.round(elapsed));
          delete host.dataset.portraitStage;
          busy=false;
          if(first){ready=true;raf=win.requestAnimationFrame(tick);}
          } catch (error) {fail(error.message||String(error));}
        };
        worker.onerror=e=>{e.preventDefault();fail(e.message||"Worker failed");};
        worker.onmessageerror=()=>fail("Worker message error");
        timer=setTimeout(()=>fail("Model loading or first-frame warmup timed out"),240000);
        worker.postMessage({type:"init",rgb},[rgb.buffer]);
      } catch(error) {fail(error.message||String(error));}
    }
    win.DrishtiFace = {
      ...original, mount, stop,
      mood:m=>{state.mood=m;},emotion:m=>{state.emotion=m;},
      level:x=>{state.open=clamp((x-.04)*1.7);state.wide=state.teeth=0;},
      viseme:(o,w,f)=>{state.open=clamp(o);state.wide=clamp(w,-1,1);state.teeth=clamp(f);},
      _lips:(w,f)=>{state.wide=clamp(w,-1,1);state.teeth=clamp(f);},
      _pose:o=>{state.open=clamp(o);}, _expr:()=>{}
    };
  }
  if (typeof module==="object" && module.exports) module.exports={cropFor,controls,install};
  else install(root);
})(typeof window==="undefined"?globalThis:window);
