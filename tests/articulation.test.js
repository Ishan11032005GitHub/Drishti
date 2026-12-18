const assert = require("node:assert/strict");
const test = require("node:test");
const {inflateSync} = require("node:zlib");
const {create,poses} = require("../faces/articulation");
const fixtures = require("./phonemes.json");

function speech(language) {
  const bytes = inflateSync(Buffer.from(fixtures[language].pcm,"base64"));
  return Float32Array.from(new Int16Array(bytes.buffer,bytes.byteOffset,bytes.length/2),n=>n/32768);
}

function stream(language,chunk){
  const {rate}=fixtures[language];
  const data=speech(language), net=create();
  for(let i=0;i<data.length;i+=chunk) net.push(data.subarray(i,i+chunk),1+i/rate,rate);
  net.finish();
  return net;
}

test("English speech distinguishes teeth, closure, round and spread on the output clock",()=>{
  assert.equal(Object.keys(poses).length,16);
  const net=stream("en-us",513);
  assert.equal(net.sample(.999),null);
  const f=net.sample(1.053), a=net.sample(1.18), v=net.sample(1.305);
  const m=net.sample(1.38), u=net.sample(1.47), s=net.sample(1.665), ee=net.sample(1.83);
  assert.deepEqual([f,a,v,m,u,s,ee].map(x=>x.label),["FV","AA","FV","MBP","OO","SZ","EE"]);
  assert.ok(f.bite>.9 && v.bite>.9 && a.o>.55 && m.seal>.98 && m.o<.01);
  assert.ok(u.w<-.7 && ee.w>.8 && ee.o<a.o);
  assert.equal(net.sample(2),null);
});

test("Hindi consonants seal, vowels open and stretch, transitions include adjacent phones",()=>{
  const net=stream("hi",301);
  const [m,a,l,p,ee]=[.042,.126,.2,.37,.47].map(t=>net.sample(1+t));
  assert.deepEqual([m,a,l,p,ee].map(x=>x.label),["MBP","AA","NL","MBP","EE"]);
  assert.ok(m.o<.01 && a.o>.65 && l.tongue>.35 && p.o<.05 && ee.w>.75);
  const another=stream("hi",1024);
  const preparation=another.sample(1.347),release=another.sample(1.394);
  assert.ok(preparation.seal>0 && preparation.seal<p.seal);
  assert.ok(release.seal>0 && release.seal<p.seal);
});

test("a packet split in the middle of a phone does not reset resampling or inference",()=>{
  for(const language of ["hi","en-us"]){
    const one=stream(language,50000),many=stream(language,127);
    assert.deepEqual(one.q,many.q);
    for(let t=1;t<1.98;t+=1/30){
      many.sample(t-1/60);
      assert.deepEqual(many.sample(t),one.sample(t));
    }
  }
});

test("late packets, real silence, irregular tails and interruptions cannot reuse prior visemes",()=>{
  const net=create(),x=speech("hi");
  net.push(x,3,22050);
  net.push(new Float32Array(2401),4,24000);
  assert.equal(net.sample(3.95),null);
  assert.equal(net.sample(4.01).o,0);
  assert.equal(net.sample(4.099).label,"REST");
  assert.equal(net.sample(4.101),null);
  net.push(x,6,22050);
  net.reset();
  net.finish();
  assert.equal(net.q.length,0);
  assert.equal(net.sample(6.1),null);
  net.push(x,6.15,22050);
  assert.equal(net.sample(6.19).label,"MBP");
});

test("long turns reclaim buffered predictions and keep absolute sample time",()=>{
  const net=create(),block=new Float32Array(2400);
  for(let i=0;i<305;i++){
    net.push(block,10+i/10,24000);
    if(i>2){
      const t=10+i/10-.17, pose=net.sample(t);
      assert.ok(pose.t<=t+1e-8 && pose.end>t);
      assert.ok(net.q.length<200);
    }
  }
  net.finish();
  assert.equal(net.sample(40.499).o,0);
  assert.equal(net.sample(40.5),null);
});

test("a bilabial seal leaves the jaw free to prepare the next vowel",()=>{
  const net=stream("hi",300);
  const first=net.sample(1.042), next=net.sample(1.126);
  assert.ok(first.seal>.97 && first.o<.01);
  assert.ok(first.jaw>.1 && first.jaw<next.jaw);
  assert.ok(next.o>.65);
});

test("short gestures do not snap across most of the articulation range in a frame",()=>{
  for(const language of ["hi","en-us"])for(const fps of [30,60,90]){
    const net=stream(language,350);
    let previous=net.sample(1.05);
    for(let t=1.05+1/fps;t<2;t+=1/fps){
      const pose=net.sample(t);
      if(!pose)break;
      for(const [key,rate] of Object.entries({o:13,w:11,jaw:6,f:9.5})){
        assert.ok(Math.abs(pose[key]-previous[key])<=rate/fps,
          language+" "+key+" at "+fps+" fps near "+t);
      }
      previous=pose;
    }
  }
});

test("an isolated 10 ms classification does not create a lip seal",()=>{
  const net=create();
  net.push(new Float32Array(4800),0,16000);
  net.finish();
  for(let i=0;i<net.q.length;i++){
    const p=net.q[i].p;
    p.fill(0);
    p[i===15?1:10]=1;
  }
  const pose=net.sample(.155);
  assert.ok(pose.seal<.05);
  assert.ok(pose.o>.55);
});

test("a first-packet vowel eases in once and an interruption clears the trajectory",()=>{
  const net=create();
  const pcm=Buffer.from(require("./vowel.json").data,"base64");
  const data=Float32Array.from(new Int16Array(pcm.buffer,pcm.byteOffset,pcm.length/2),v=>v/32768);
  net.push(data.subarray(0,2400),5,24000);
  net.push(data.subarray(2400),5.1,24000);
  net.finish();
  assert.equal(net.sample(5).o,0);
  assert.ok(net.sample(5.015).o<.25);
  assert.ok(net.sample(5.065).o>.6);
  assert.ok(net.sample(5.1).o>.6);
  net.reset();
  assert.equal(net.sample(5.12),null);
});

test("a supported 20 ms stop remains visible at both edges of a 30 fps interval",()=>{
  const net=create();
  net.push(new Float32Array(4800),0,16000);
  net.finish();
  for(let i=0;i<net.q.length;i++){
    const p=net.q[i].p;
    p.fill(0);
    p[i===14 || i===15 ? 1 : 12]=1;
  }
  const before=net.sample(.1),left=net.sample(.15-1/60),right=net.sample(.15+1/60),after=net.sample(.2);
  assert.ok(before.o>.2 && after.o>.2);
  for(const lip of [left,right]){
    assert.ok(lip.seal>.75 && lip.o<.03);
    assert.ok(Math.abs(lip.jaw-before.jaw)<.03);
  }
});
