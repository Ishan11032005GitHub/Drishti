const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const {mouthWeights,targetMood,weightsAt,transition,validMeta,install}=require("../faces/atlas-portrait");
test("viseme weights remain normalized and nonnegative across full input range",()=>{
  for(let o=0;o<=1.001;o+=.05)for(let w=-1;w<=1.001;w+=.1)for(let t=0;t<=1.001;t+=.1){
    const p=mouthWeights(o,w,t);
    assert.ok(p.every(v=>v>=0&&v<=1));
    assert.ok(Math.abs(p.reduce((sum,x)=>sum+x,0)-1)<1e-6);
  }
});
test("closed, open, spread, rounded and teeth visual shapes are distinct",()=>{
  assert.deepEqual(mouthWeights(0,1,1),[1,0,0,0,0,0]);
  assert.equal(mouthWeights(1,0,0)[2],1);
  assert.equal(mouthWeights(1,1,0)[3],1);
  assert.equal(mouthWeights(1,-1,0)[4],1);
  assert.equal(mouthWeights(1,0,1)[5],1);
});
test("smoothing is frame-rate independent; rapid consonant closures settle",()=>{
  let v=1;for(let i=0;i<6;i++)v=transition(v,0,16,32);
  assert.ok(v<.06);
  assert.ok(Math.abs(v-transition(1,0,96,32))<1e-9);
});
test("mood selection distinguishes speech emotional states from listening",()=>{
  assert.equal(targetMood("speaking","concerned"),"concerned");
  assert.equal(targetMood("thinking","bright"),"serious");
  assert.equal(targetMood("listening","bright"),"neutral");
  assert.deepEqual(weightsAt([0,0,1,0,0,0],mouthWeights(1,1,0)),[{row:2,col:3,weight:1}]);
});
test("both real neural atlases match original source identities and metadata",()=>{
  for(const id of ["dev","gauri"]){
    const dir=path.join(__dirname,"../faces");
    const m=JSON.parse(fs.readFileSync(path.join(dir,"atlas",id+".json"),"utf8"));
    const portrait=fs.readFileSync(path.join(dir,id+".webp"));
    const atlas=fs.readFileSync(path.join(dir,"atlas",id+".webp"));
    assert.equal(m.sourceSha256,crypto.createHash("sha256").update(portrait).digest("hex"));
    assert.ok(validMeta(m,{naturalWidth:768,naturalHeight:768},id));
    assert.ok(atlas.length>10000&&atlas.toString("ascii",0,4)==="RIFF"&&atlas.toString("ascii",8,12)==="WEBP");
    assert.equal(m.modelSha256,"335f98b44e5fab3577b15c3ec53eddd39be228f072d98d7ce11232bcf1c42afd");
  }
});
test("legacy and live neural diagnostics are not overridden",()=>{
  for(const search of ["?portrait=neural","?portrait=legacy"]){
    const api={stop(){}};const w={DrishtiFace:api,location:{search}};install(w);assert.equal(w.DrishtiFace,api);
  }
  const api={stop(){}};const w={DrishtiFace:api,location:{search:""}};install(w);assert.notEqual(w.DrishtiFace,api);
});
test("atlas default is isolated to renderer script; no new audio processing",()=>{
  const code=fs.readFileSync(path.join(__dirname,"../faces/atlas-portrait.js"),"utf8");
  assert.doesNotMatch(code,/getUserMedia|AudioContext|WebSocket|speechSynthesis|\/api\//);
  const page=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
  assert.match(page,/faces\/atlas-portrait\.js\?v=6/);
});
test("default renderer loads atlas, responds to live visemes, draws frames, stops cleanly",async()=>{
  const fs=require("node:fs");const data=JSON.parse(fs.readFileSync(path.join(__dirname,"../faces/atlas/dev.json")));
  const lm=JSON.parse(fs.readFileSync(path.join(__dirname,"../faces/landmarks.json")));
  let next,removed=0,draws=0,raf=0;
  const ctx={drawImage(){draws++;},clearRect(){},createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},putImageData(){}};
  const img={style:{visibility:""},naturalWidth:768,naturalHeight:768,decode:async()=>{}};
  const host={dataset:{},isConnected:true,querySelector:()=>img,insertBefore(){}};
  const w={location:{search:""},DrishtiFace:{stop(){},preload(){return "existing";}},
    Image:function(){this.naturalWidth=1792;this.naturalHeight=1536;this.decode=async()=>{};},
    document:{createElement:()=>({setAttribute(){},getContext:()=>ctx,remove(){removed++;}})},
    fetch:async(url)=>({ok:true,json:async()=>url.includes("landmarks")?lm:data}),
    requestAnimationFrame(fn){next=fn;return ++raf;},cancelAnimationFrame(){next=null;},performance:{now:()=>0}};
  install(w);await w.DrishtiFace.mount(host,"dev");
  assert.equal(w.DrishtiFace.preload(),"existing");
  w.DrishtiFace.mood("speaking");w.DrishtiFace.emotion("bright");w.DrishtiFace.viseme(1,1,0);
  next(16);assert.equal(host.dataset.portraitRenderer,"atlas-active");
  assert.equal(img.style.visibility,"hidden");assert.ok(draws>3);
  next(32);w.DrishtiFace.viseme(0,0,0);next(48);
  w.DrishtiFace.stop();assert.equal(removed,1);assert.equal(img.style.visibility,"");assert.equal(next,null);
});

test("mouth opens more gradually while speech is active and settles quickly when silent",async()=>{
  const data=JSON.parse(fs.readFileSync(path.join(__dirname,"../faces/atlas/dev.json")));
  const lm=JSON.parse(fs.readFileSync(path.join(__dirname,"../faces/landmarks.json")));
  let next,tiles=[];
  const ctx={globalAlpha:1,drawImage(...args){if(args.length===9&&args[0].naturalWidth===1792)tiles.push({col:args[1]/256,alpha:this.globalAlpha});},clearRect(){},createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},putImageData(){}};
  const img={style:{visibility:""},naturalWidth:768,naturalHeight:768,decode:async()=>{}};
  const host={dataset:{},isConnected:true,querySelector:()=>img,insertBefore(){}};
  const w={location:{search:""},DrishtiFace:{stop(){}},
    Image:function(){this.naturalWidth=1792;this.naturalHeight=1536;this.decode=async()=>{};},
    document:{createElement:()=>({setAttribute(){},getContext:()=>ctx,remove(){}})},
    fetch:async(url)=>({ok:true,json:async()=>url.includes("landmarks")?lm:data}),
    requestAnimationFrame(fn){next=fn;return 1;},cancelAnimationFrame(){next=null;},performance:{now:()=>0}};
  install(w);await w.DrishtiFace.mount(host,"dev");
  w.DrishtiFace.viseme(1,0,0);next(16);
  assert.ok(tiles.some(t=>t.col===1));
  assert.ok(!tiles.some(t=>t.col===2),"brief onset should not jump directly to wide-open mouth");
  const opening=tiles.find(t=>t.col===1).alpha;
  assert.ok(Math.abs(opening-(1-Math.exp(-16/60))/.38)<1e-6);
  tiles=[];w.DrishtiFace.viseme(0,0,0);next(32);
  const closing=tiles.find(t=>t.col===1).alpha;
  assert.ok(Math.abs(closing-opening*Math.exp(-16/32))<1e-6);
  w.DrishtiFace.stop();
});

function rendererHarness(id){
  let timer,frame,layer,loss,watch,now=0;
  const h={blocked:true,layers:0,loads:0,delays:[],get layer(){return layer;},
    tick(){frame(now+=16);},lose(){loss();},timeout(){now+=5000;watch();},
    retry(){const cb=timer;timer=null;return cb();},pending:()=>!!timer};
  const img={style:{transform:""},naturalWidth:768,naturalHeight:768,decode:async()=>{}};
  const host={dataset:{},isConnected:true,clientWidth:420,clientHeight:450,
    querySelector:()=>img,appendChild:node=>{layer=node;h.layers++;},insertBefore(){}};
  const ctx={drawImage(){},clearRect(){},createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},putImageData(){}};
  const w={location:{search:""},performance:{now:()=>now},cancelAnimationFrame(){frame=null;},
    requestAnimationFrame(fn){frame=fn;return 1;},
    setTimeout(fn,ms){timer=fn;h.delays.push(ms);return 1;},clearTimeout(){timer=null;},
    setInterval(fn){watch=fn;return 1;},clearInterval(){watch=null;},
    Image:function(){h.loads++;this.naturalWidth=1792;this.naturalHeight=1536;this.decode=async()=>{};},
    fetch:async url=>({ok:!h.blocked,json:async()=>JSON.parse(fs.readFileSync(path.join(__dirname,"..",url.split("?")[0])))}),
    document:{createElement(tag){
      if(tag==="span")return {style:{},setAttribute(){},remove(){layer=null;}};
      return {setAttribute(){},getContext:()=>ctx,addEventListener(_,fn){loss=fn;},remove(){}};
    }}};
  install(w);
  return Object.assign(h,{face:w.DrishtiFace,data:host.dataset,start:()=>w.DrishtiFace.mount(host,id)});
}
for(const id of ["dev","gauri"])test(id+" exhausts primary retries before backup and restores full motion on first rendered frame",async()=>{
  const h=rendererHarness(id);
  const call=h.start();
  assert.equal(h.layers,0);
  h.face.viseme(.35,0,0);
  await call;
  await h.retry();
  assert.equal(h.layers,0);
  await h.retry();
  assert.deepEqual(h.delays,[100,350,3000]);
  assert.equal(h.data.portraitRenderer,"speech-layer");
  assert.equal(h.layer.style.opacity,"0.5");
  const sprite=Buffer.from(h.layer.style.background.split("base64,")[1].split(")")[0],"base64");
  assert.equal(sprite.toString("ascii",8,12),"WEBP");
  h.face.viseme(0,0,0);
  assert.equal(h.layer.style.opacity,"0");
  h.blocked=false;
  await h.retry();
  assert.ok(h.layer);
  h.tick();
  assert.equal(h.layer,null);
  assert.equal(h.data.portraitRenderer,"atlas-active");
  assert.equal(h.data.portraitError,undefined);
  h.face.stop();
});
test("temporary network failure, context loss and heartbeat stall recover without backup",async()=>{
  const h=rendererHarness("dev");
  await h.start();h.blocked=false;
  await h.retry();h.tick();
  h.lose();await h.retry();
  for(let i=0;i<32;i++)h.tick();
  h.timeout();await h.retry();h.tick();
  assert.equal(h.data.portraitRenderer,"atlas-active");
  assert.equal(h.loads,2);
  assert.equal(h.layers,0);
  h.face.stop();
});
test("persistent failure bounds retries and hanging up cancels recovery",async()=>{
  const h=rendererHarness("dev");
  await h.start();
  for(let i=0;i<8;i++)await h.retry();
  assert.equal(h.layers,1);
  assert.equal(h.delays.at(-1),30000);
  h.face.stop();
  assert.equal(h.layer,null);
  assert.equal(h.pending(),false);
  assert.equal(h.data.portraitRenderer,undefined);
});
