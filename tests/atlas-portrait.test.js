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
  assert.match(page,/faces\/atlas-portrait\.js\?v=5/);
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

for(const id of ["dev","gauri"])test(id+" keeps speech motion without atlas, Canvas or WebGL",async()=>{
  let layer,release;
  const img={style:{transform:""},decode:async()=>{}};
  const host={dataset:{},isConnected:true,clientWidth:420,clientHeight:450,
    querySelector:()=>img,appendChild:node=>{layer=node;}};
  const w={location:{search:""},performance:{now:()=>0},cancelAnimationFrame(){},
    Image:function(){this.decode=()=>new Promise(resolve=>{release=resolve;});},
    fetch:async()=>({ok:false}),document:{createElement(tag){
      assert.equal(tag,"span");
      return {style:{},setAttribute(){},remove(){layer=null;}};
    }}};
  install(w);
  const call=w.DrishtiFace.mount(host,id);
  assert.equal(layer.style.opacity,"0");
  w.DrishtiFace.viseme(.35,0,0);
  assert.equal(layer.style.opacity,"0.5");
  const sprite=Buffer.from(layer.style.background.split("base64,")[1].split(")")[0],"base64");
  assert.equal(sprite.toString("ascii",8,12),"WEBP");
  assert.ok(parseFloat(layer.style.width)>80);
  release();await call;
  assert.equal(host.dataset.portraitRenderer,"speech-layer");
  w.DrishtiFace.viseme(.8,0,0);
  assert.equal(layer.style.opacity,"1");
  w.DrishtiFace.viseme(0,0,0);
  assert.equal(layer.style.opacity,"0");
  w.DrishtiFace.stop();
  assert.equal(layer,null);
  assert.equal(img.style.transform,"");
});
