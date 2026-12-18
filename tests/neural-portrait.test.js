const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {cropFor,controls,install}=require("../faces/neural-portrait.js");

test("both existing identities fit a bounded source crop",()=>{
  const lm=JSON.parse(fs.readFileSync(path.join(__dirname,"../faces/landmarks.json")));
  for(const id of ["dev","gauri"]) {
    for(const [w,h] of [[768,768],[640,800],[800,640]]) {
      const c=cropFor(lm[id],w,h);
      assert.ok(c.x>=0&&c.y>=0&&c.x+c.side<=w&&c.y+c.side<=h);
      for(const eye of lm[id].eyes) assert.ok(eye.cx*w>c.x&&eye.cx*w<c.x+c.side&&eye.cy*h>c.y&&eye.cy*h<c.y+c.side);
      assert.ok(lm[id].mouth.chin*h<c.y+c.side);
    }
  }
});
test("rejects absent / invalid landmarks",()=>{
  assert.throws(()=>cropFor(null,768,768));
  assert.throws(()=>cropFor({eyes:[{},{}],mouth:{}},768,768));
});
test("model controls are finite, bounded and distinguish mouth and mood",()=>{
  for(const mood of ["listening","thinking","speaking"])for(const emotion of ["neutral","bright","warm","serious","concerned","curious"]) {
    const c=controls({mood,emotion,open:Infinity,wide:NaN,teeth:-5},4200);
    assert.equal(c.exp.length,30);assert.equal(c.pose.length,3);
    assert.ok([...c.exp,...c.pose].every(x=>Number.isFinite(x)&&Math.abs(x)<=1));
  }
  let s={mood:"speaking",emotion:"neutral",open:0,wide:0,teeth:0};
  assert.notDeepEqual(controls(s,200).exp,controls({...s,open:.8},200).exp);
  assert.notDeepEqual(controls({...s,open:.6,wide:1},200).exp,controls({...s,open:.6,wide:-1},200).exp);
  assert.notDeepEqual(controls(s,200).exp,controls({...s,emotion:"concerned"},200).exp);
  assert.notDeepEqual(controls(s,90).exp,controls(s,200).exp);
});
test("explicit legacy switch keeps exact original renderer object",()=>{
  const api={stop(){}}; const w={DrishtiFace:api,location:{search:"?portrait=legacy"}};
  install(w); assert.equal(w.DrishtiFace,api);
});
test("explicit neural mode keeps interface; missing worker is a still-photo fallback",async()=>{
  let stopped=0;
  const api={stop(){stopped++;},preload(){return "landmarks";}};
  const w={DrishtiFace:api,location:{search:"?portrait=neural"},cancelAnimationFrame(){}};
  install(w); assert.notEqual(w.DrishtiFace,api);assert.equal(w.DrishtiFace.preload(),"landmarks");
  for(const method of ["mount","stop","mood","emotion","level","viseme","_pose","_expr","_lips"])assert.equal(typeof w.DrishtiFace[method],"function");
  const img={style:{visibility:""}},host={dataset:{},isConnected:true,querySelector:()=>img};
  await w.DrishtiFace.mount(host,"dev");
  assert.equal(host.dataset.portraitRenderer,"neural-fallback");
  assert.equal(img.style.visibility,"");assert.equal(stopped,1);
  w.DrishtiFace.stop();assert.equal(stopped,2);
});
test("closing call before async image setup prevents stale worker from mounting",async()=>{
  let resolveImage;
  const img={style:{visibility:""},complete:false,decode:()=>new Promise(resolve=>resolveImage=resolve)};
  const host={dataset:{},isConnected:true,querySelector:()=>img};
  let workers=0;
  const w={DrishtiFace:{stop(){}},location:{search:"?portrait=neural"},cancelAnimationFrame(){},isSecureContext:true,Worker:function(){workers++;},fetch:async()=>({ok:true,json:async()=>({})})};
  install(w);const pending=w.DrishtiFace.mount(host,"dev");
  w.DrishtiFace.stop();resolveImage();await pending;
  assert.equal(workers,0);assert.equal(img.style.visibility,"");
});
test("worker policy is restricted to exact worker path; Docker copies faces directory",()=>{
  const server=fs.readFileSync(path.join(__dirname,"../server.js"),"utf8");
  const docker=fs.readFileSync(path.join(__dirname,"../Dockerfile"),"utf8");
  assert.match(server,/file === path.join\(ROOT, "faces", "neural-worker.js"\)/);
  assert.match(server,/portraitWorker \?\s+"default-src 'none'/);
  assert.match(docker,/COPY .* faces \.\/faces/);
});
test("successful worker frame replaces still, forwards visual controls and terminates on stop",async()=>{
  const lm=JSON.parse(fs.readFileSync(path.join(__dirname,"../faces/landmarks.json")));
  let queued, worker, removed=0, created=0;
  const ctx={
    drawImage(){},clearRect(){},putImageData(){},
    getImageData(){return {data:new Uint8ClampedArray(256*256*4)};},
    createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};}
  };
  const img={style:{visibility:""},complete:true,naturalWidth:768,naturalHeight:768};
  const host={dataset:{},isConnected:true,querySelector:()=>img,insertBefore(){}};
  const w={
    DrishtiFace:{stop(){}},location:{search:"?portrait=neural"},isSecureContext:true,
    document:{createElement(){created++;return {style:{},getContext:()=>ctx,setAttribute(){},remove(){removed++;}};}},
    fetch:async()=>({ok:true,json:async()=>lm}),
    Worker:function(){worker=this;this.messages=[];this.postMessage=x=>this.messages.push(x);this.terminate=()=>{this.terminated=true;};},
    requestAnimationFrame(fn){queued=fn;return 1;},cancelAnimationFrame(){queued=null;},
    performance:{now:()=>120},ImageData:function(){}
  };
  install(w);
  try {
    await w.DrishtiFace.mount(host,"gauri");
    assert.equal(worker.messages[0].type,"init");
    assert.equal(worker.messages[0].rgb.length,3*256*256);
    assert.equal(host.dataset.portraitRenderer,"neural-loading");
    worker.onmessage({data:{type:"stage",stage:"first-frame"}});
    assert.equal(host.dataset.portraitStage,"first-frame");
    assert.equal(img.style.visibility,"");
    worker.onmessage({data:{type:"ready",rgba:new Uint8ClampedArray(256*256*4),warmupMs:42000}});
    assert.equal(host.dataset.portraitRenderer,"neural-active");
    assert.equal(host.dataset.portraitFrameMs,"42000");
    w.DrishtiFace.mood("speaking");w.DrishtiFace.emotion("bright");w.DrishtiFace.viseme(.8,-.4,.1);
    queued(100);assert.equal(worker.messages.length,2);
    assert.equal(worker.messages[1].type,"frame");
    assert.equal(worker.messages[1].exp.length,30);
    queued(110);assert.equal(worker.messages.length,2,"only one frame in flight");
    worker.onmessage({data:{type:"frame",rgba:new Uint8ClampedArray(256*256*4)}});
    assert.equal(host.dataset.portraitRenderer,"neural-active");
    assert.equal(img.style.visibility,"hidden");
    assert.equal(created,4);
  } finally {w.DrishtiFace.stop();}
  assert.equal(img.style.visibility,"");
  assert.equal(removed,1);
  assert.equal(worker.terminated,true);
  assert.equal(queued,null);
});
