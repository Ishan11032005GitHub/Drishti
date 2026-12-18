const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const intent = require('../astrologer-intent');
const dir = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(dir, 'live-voice.js'), 'utf8');

test('explicit human astrologer requests route without birth details, including Hindi and Hinglish', () => {
  for (const phrase of ['Recommend human astrologers', 'Who is the best astrologer for marriage?', 'Suggest an astrologer', 'Jeevan Niti ke kaunse astrologer se baat karun?', 'मुझे एक अच्छा ज्योतिषी बताइए', 'book an astrologer']) {
    assert.equal(intent.isRecommendation(phrase), true, phrase);
  }
  for (const phrase of ['Are you a real astrologer?', 'Explain my Mahadasha', 'What is an astrologer?', 'How to become an astrologer?', 'What are the marriage transits?']) {
    assert.equal(intent.isRecommendation(phrase), false, phrase);
  }
});

function createHarness() {
  const dom = new Map(), sockets = [], buffers = [], frames = [];
  function el() {
    return { style: {setProperty(){}}, dataset: {}, classList:{add(){},remove(){},toggle(){}},
      addEventListener(){}, setAttribute(){}, querySelector(){return el()}, hidden: true, textContent:'', innerHTML:'' };
  }
  function elem(id) { if(!dom.has(id)) dom.set(id,el()); return dom.get(id); }
  function node() { return {connect(){},disconnect(){}}; }
  function gain() { return {...node(),gain:{value:1,setTargetAtTime(v){this.value=v}}}; }
  const fakeCtx = {
    state:'running', sampleRate:48000, currentTime:1, outputLatency:0, baseLatency:0,
    destination:node(), resume:async()=>{}, close:async()=>{},
    createAnalyser(){return {...node(), fftSize:256, frequencyBinCount:128, getByteTimeDomainData(a){a.fill(128)}}},
    createGain:gain, createBiquadFilter(){return {...node(),frequency:{value:0}}},
    createBuffer(ch,len,rate){const arrays=Array.from({length:ch},()=>new Float32Array(len));return {duration:len/rate,getChannelData(i){return arrays[i]}}},
    createBufferSource(){const b={...node(),start(t){this.at=t; if(!this.loop)buffers.push(this)},stop(){}};return b},
    createMediaStreamSource:node, createScriptProcessor(){return {...node(),onaudioprocess:null}}
  };
  class WS {
    constructor(){this.readyState=1;this.sent=[];sockets.push(this)}
    send(s){this.sent.push(JSON.parse(s))}
    close(){this.readyState=3}
    emit(message){this.onmessage({data:JSON.stringify(message)})}
  }
  const tracks=[{enabled:true,stop(){}}], face={moods:[],emotion(){},viseme(){},mood(m){this.moods.push(m)},stop(){}};
  const context = {
    window:{AudioContext:function(){return fakeCtx},DrishtiAstrologerIntent:intent,DrishtiFace:face},
    document:{querySelector:elem,createElement:el,body:{appendChild(){}},documentElement:el(),addEventListener(){}},
    navigator:{mediaDevices:{getUserMedia:async()=>({getTracks:()=>tracks,getAudioTracks:()=>tracks})}},
    localStorage:{getItem(){return null},setItem(){},removeItem(){}},
    fetch:async(url)=>({ok:true,json:async()=>String(url).includes('/token')?{token:'test',model:'models/gemini-4-live'}:{ok:true,source:'live',astrologers:[{name:'Test Directory Expert',url:'https://jeevaniti.com/pages/astrologer-test',specialities:['Career']}]}}),
    WebSocket:WS, URL, AbortSignal, performance, console, setTimeout, clearTimeout, setInterval, clearInterval,
    requestAnimationFrame(fn){frames.push(fn);return frames.length},cancelAnimationFrame(){},btoa,atob,TextDecoder
  };
  vm.createContext(context); vm.runInContext(source,context);
  const live=context.window.DrishtiLive;
  live.init({mode:'vedic',tools:{}});
  const wait=()=>new Promise(resolve=>setImmediate(resolve));
  return {live,dom,sockets,buffers,face,fakeCtx,wait};
}

test('voice/video setup requests input and output transcripts and omits unsupported affective dialog', () => {
  const {live}=createHarness(), setup=live._test.setup();
  assert.ok(setup.inputAudioTranscription);
  assert.ok(setup.outputAudioTranscription);
  assert.equal(setup.enableAffectiveDialog,undefined);
  assert.equal(setup.realtimeInputConfig.automaticActivityDetection.startOfSpeechSensitivity,'START_SENSITIVITY_HIGH');
  assert.ok(setup.tools[0].functionDeclarations.find(x=>x.name==='show_astrologers'));
});
test('audio playback and expressions use continuous audio-clock scheduling even after rebuffering', () => {
  const {live}=createHarness(), t=live._test;
  assert.equal(t.scheduleStart(1,1.3,true),1.3);
  assert.ok(t.scheduleStart(1,0,false)>1);
  assert.equal(t.durationSeconds('1.234s'),1.234);
  assert.equal(t.durationSeconds(undefined),null);
  const spans=[{start:10,duration:1,offset:0},{start:12,duration:1,offset:1}];
  assert.equal(t.audioOffsetAt(11.5,spans),null);
  assert.equal(t.audioOffsetAt(12.25,spans),1.25);
  assert.equal(t.expressionAt(1.25,[{at:0,mood:'concerned'},{at:1.1,mood:'bright'}]),'bright');
  assert.equal(t.expressionAt(null,[]),'neutral');
});
test('streaming microphone resampler preserves a constant signal through arbitrary block boundaries',()=>{
  const {live}=createHarness(), resample=live._test.makeResampler(48000);
  let samples=[];
  for(let i=0;i<12;i++)samples.push(...resample(new Float32Array(2048).fill(.5)));
  assert.ok(samples.length>8000);
  assert.ok(samples.slice(50).every(x=>Math.abs(x-16383)<10));
});
test('voice and video do not switch to listening in the middle of streamed generation; actual interruption flushes playback',async()=>{
  for(const video of [false,true]){
    const h=createHarness();
    try{
      h.live.start(video?{video:true,persona:{name:'Test',voice:'Gacrux',gender:'female'},faceHtml:''}:undefined);
      for(let i=0;i<10&&!h.sockets.length;i++)await h.wait();
      const ws=h.sockets[0]; assert.ok(ws);
      ws.onopen();ws.emit({setupComplete:{}});
      const chunk=Buffer.alloc(4800,1).toString('base64');
      ws.emit({serverContent:{modelTurn:{parts:[{inlineData:{data:chunk}}]}}});
      assert.equal(h.dom.get('#lvState').textContent,video?'Test is speaking':'Drishti is speaking');
      h.buffers.at(-1).onended();
      assert.match(h.dom.get('#lvState').textContent,/is speaking/);
      ws.emit({serverContent:{modelTurn:{parts:[{inlineData:{data:chunk}}]}}});
      ws.emit({serverContent:{interrupted:true}});
      assert.equal(h.dom.get('#lvState').textContent,'Listening…');
      ws.emit({serverContent:{modelTurn:{parts:[{inlineData:{data:chunk}}]}}});
      ws.emit({serverContent:{turnComplete:true}});
      h.buffers.at(-1).onended();
      assert.equal(h.dom.get('#lvState').textContent,'Listening…');
    } finally {h.live.end()}
  }
});
test('voice and video tool returns actual named directory entries and renders booking links', async()=>{
  for(const video of [false,true]){
    const h=createHarness();
    try{
      h.live.start(video?{video:true,persona:{name:'Test',voice:'Gacrux',gender:'female'},faceHtml:''}:undefined);
      for(let i=0;i<10&&!h.sockets.length;i++)await h.wait();
      const ws=h.sockets[0];ws.onopen();ws.emit({setupComplete:{}});
      ws.emit({toolCall:{functionCalls:[{id:'directory-1',name:'show_astrologers',args:{topic:'career'}}]}});
      await h.wait();await h.wait();
      const response=ws.sent.findLast(x=>x.toolResponse).toolResponse.functionResponses[0].response.result;
      assert.equal(response.astrologers[0].name,'Test Directory Expert');
      assert.match(h.dom.get('#lvPicks').innerHTML,/Test Directory Expert/);
      assert.equal(h.dom.get('#lvPicks').hidden,false);
    } finally {h.live.end()}
  }
});
test('explicit speech recommendation still displays and asks for spoken names if model misses its tool',async()=>{
  const h=createHarness();
  try{
    h.live.start();for(let i=0;i<10&&!h.sockets.length;i++)await h.wait();
    const ws=h.sockets[0];ws.onopen();ws.emit({setupComplete:{}});
    ws.emit({serverContent:{inputTranscription:{text:'Recommend a human astrologer for career'}}});
    ws.emit({serverContent:{outputTranscription:{text:'You can talk to an astrologer.'},turnComplete:true}});
    await h.wait();await h.wait();
    assert.match(h.dom.get('#lvPicks').innerHTML,/Test Directory Expert/);
    assert.ok(ws.sent.some(x=>JSON.stringify(x).includes('You have not yet named the human astrologers')));
  }finally{h.live.end()}
});
