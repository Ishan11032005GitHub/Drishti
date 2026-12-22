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

function createHarness({worklet=false,aec=false,latency=0,config={},userAgent='',avatar=null}={}) {
  const dom = new Map(), sockets = [], buffers = [], frames = [], processors=[], worklets=[], requests=[];
  let clock=100000; class FakeDate extends Date {static now(){return clock}}
  function el() {
    return { style: {setProperty(){}}, dataset: {}, classList:{add(){},remove(){},toggle(){}},
      addEventListener(){}, setAttribute(){}, querySelector(){return el()}, hidden: true, textContent:'', innerHTML:'' };
  }
  function elem(id) { if(!dom.has(id)) dom.set(id,el()); return dom.get(id); }
  function node() { return {connect(){},disconnect(){}}; }
  function gain() { return {...node(),gain:{value:1,setTargetAtTime(v){this.value=v}}}; }
  const fakeCtx = {
    state:'running', sampleRate:48000, currentTime:1, outputLatency:latency, baseLatency:0,
    destination:node(), resume:async()=>{}, close:async()=>{},
    createAnalyser(){return {...node(), fftSize:256, frequencyBinCount:128, getByteTimeDomainData(a){a.fill(128)}}},
    createGain:gain, createBiquadFilter(){return {...node(),frequency:{value:0}}},
    createBuffer(ch,len,rate){const arrays=Array.from({length:ch},()=>new Float32Array(len));return {duration:len/rate,getChannelData(i){return arrays[i]}}},
    createBufferSource(){const b={...node(),start(t){this.at=t; if(!this.loop)buffers.push(this)},stop(){}};return b},
    createMediaStreamSource:node, createScriptProcessor(){const p={...node(),onaudioprocess:null};processors.push(p);return p}
  };
  if(worklet)fakeCtx.audioWorklet={addModule:async()=>{}};
  class FakeWorklet{constructor(){Object.assign(this,node(),{port:{onmessage:null}});worklets.push(this)}}
  class WS {
    constructor(){this.readyState=1;this.sent=[];sockets.push(this)}
    send(s){this.sent.push(JSON.parse(s))}
    close(){this.readyState=3}
    emit(message){this.onmessage({data:JSON.stringify(message)})}
    binary(message){context.testBytes=Array.from(Buffer.from(JSON.stringify(message)));this.onmessage({data:vm.runInContext('Uint8Array.from(testBytes).buffer',context)})}
  }
  const tracks=[{enabled:true,stop(){},getSettings(){return {echoCancellation:aec}}}], face={moods:[],emotions:[],visemes:[],emotion(m){this.emotions.push(m)},viseme(...v){this.visemes.push(v)},mood(m){this.moods.push(m)},stop(){}};
  const opened=[];
  const context = {
    window:{open(u){opened.push(u);return {}},AudioContext:function(){return fakeCtx},DrishtiAstrologerIntent:intent,DrishtiFace:face,...(avatar?{DrishtiAvatar:avatar}:{}),...(worklet?{AudioWorkletNode:FakeWorklet}:{})},
    document:{querySelector:elem,createElement:el,body:{appendChild(){}},documentElement:el(),addEventListener(){}},
    navigator:{userAgent,mediaDevices:{getUserMedia:async()=>({getTracks:()=>tracks,getAudioTracks:()=>tracks})}},
    localStorage:{getItem(){return null},setItem(){},removeItem(){}},
    fetch:async(url,options)=>{requests.push({url,options});return {ok:true,json:async()=>String(url).includes('/token')?{token:'test',model:'models/gemini-4-live',setupPolicy:'token-bound-context-v1'}:{ok:true,source:'live',astrologers:[{name:'Test Directory Expert',url:'https://jeevaniti.com/pages/astrologer-test',specialities:['Career']}]}}},
    WebSocket:WS, URL, AbortSignal, performance, Date:FakeDate, console, setTimeout, clearTimeout, setInterval, clearInterval,
    requestAnimationFrame(fn){frames.push(fn);return frames.length},cancelAnimationFrame(){},btoa,atob,TextDecoder
  };
  vm.createContext(context); vm.runInContext(source,context);
  const live=context.window.DrishtiLive;
  live.init({mode:'vedic',tools:{},...config});
  const wait=()=>new Promise(resolve=>setImmediate(resolve));
  return {live,dom,sockets,buffers,face,fakeCtx,wait,opened,tracks,processors,worklets,requests,frame(){frames.shift()?.(performance.now())},advance(ms){clock+=ms;fakeCtx.currentTime+=ms/1000}};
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
test('asking to connect opens the recommended astrologer booking page (tool and missed-tool fallback)', async()=>{
  for(const viaTool of [true,false]){
    const h=createHarness();
    try{
      h.live.start();for(let i=0;i<10&&!h.sockets.length;i++)await h.wait();
      const ws=h.sockets[0];ws.onopen();ws.emit({setupComplete:{}});
      ws.emit({toolCall:{functionCalls:[{id:'directory-1',name:'show_astrologers',args:{topic:'career'}}]}});
      await h.wait();await h.wait();
      if(viaTool){
        ws.emit({toolCall:{functionCalls:[{id:'c1',name:'connect_astrologer',args:{name:'Test Expert ji'}}]}});
        await h.wait();await h.wait();
        const r=ws.sent.findLast(x=>x.toolResponse).toolResponse.functionResponses[0].response.result;
        assert.equal(r.opening,'Test Directory Expert');
      } else {
        ws.emit({serverContent:{inputTranscription:{text:'Please connect me with him'}}});
        ws.emit({serverContent:{outputTranscription:{text:'Sure.'},turnComplete:true}});
        await new Promise(r=>setTimeout(r,1600));await h.wait();await h.wait();
      }
      assert.deepEqual(h.opened,['https://jeevaniti.com/pages/astrologer-test']);
      assert.match(h.dom.get('#lvPicks').innerHTML,/Book Your Slot|Opening booking page/);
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

function audioChunk(seconds=0.1,rate=24000,amplitude=.18) {
  const pcm=Buffer.alloc(Math.round(seconds*rate)*2);
  for(let i=0;i<pcm.length/2;i++) pcm.writeInt16LE(Math.round(amplitude*32767*Math.sin(i*2*Math.PI*220/rate)),i*2);
  return {inlineData:{data:pcm.toString('base64'),mimeType:'audio/pcm;rate='+rate}};
}
async function openCall(h,video) {
  h.live.start(video?{video:true,persona:{name:'Test',voice:'Gacrux',gender:'female'},faceHtml:''}:undefined);
  for(let i=0;i<10&&!h.sockets.length;i++) await h.wait();
  const ws=h.sockets[0]; assert.ok(ws);ws.onopen();ws.binary({setupComplete:{}});return ws;
}
function output(ws,part) {ws.binary({serverContent:{modelTurn:{parts:[part]}}})}
function sendMic(h,amplitude,n=1) {
  for(let k=0;k<n;k++) {
    const samples=new Float32Array(h.worklets.length?1536:2048);
    for(let i=0;i<samples.length;i++)samples[i]=amplitude*Math.sin(2*Math.PI*440*i/48000);
    h.advance(samples.length/48);
    if(h.worklets.length) h.worklets[0].port.onmessage({data:samples});
    else h.processors[0].onaudioprocess({inputBuffer:{getChannelData:()=>samples},outputBuffer:{getChannelData:()=>new Float32Array(samples.length)}});
  }
}
function micPackets(ws) {return ws.sent.filter(x=>x.realtimeInput?.audio).map(x=>Buffer.from(x.realtimeInput.audio.data,'base64'))}
function voiced(packet) {for(let i=0;i+1<packet.length;i+=2)if(Math.abs(packet.readInt16LE(i))>100)return true;return false}

test('adaptive streaming clock: contiguous chunks, fast underrun recovery, bounded next-turn jitter buffer',()=>{
  const t=createHarness().live._test,c=t.makePlaybackClock();
  const a=c.start(1,0,.1),b=c.start(1.08,a+.1,.1),end=b+.1;
  assert.ok(Math.abs(a-1.18)<1e-8);
  assert.ok(Math.abs(b-(a+.1))<1e-8);
  // 180 ms network starvation: old logic added 220 ms; now only 24 ms.
  const recovery=c.start(end+.18,end,.1);
  assert.ok(Math.abs((recovery-end)-.204)<1e-8);
  c.endTurn();
  const start=c.start(5,0,.1);
  assert.ok(start-5>.18 && start-5<=.360001);
});

test('PCM mime sample rate is honored and unsupported encodings are not misplayed',async()=>{
  const h=createHarness();try{
    const ws=await openCall(h,false);
    output(ws,audioChunk(.1,32000));assert.ok(Math.abs(h.buffers[0].buffer.duration-.1)<1e-9);
    const count=h.buffers.length;output(ws,{inlineData:{data:Buffer.alloc(20).toString('base64'),mimeType:'audio/mp3'}});
    assert.equal(h.buffers.length,count);
  }finally{h.live.end()}
});

test('voice and video microphone is full duplex with AEC, and fallback allows barge-in on both capture paths',async()=>{
  for(const video of [false,true])for(const worklet of [false,true])for(const aec of [false,true]){
    const h=createHarness({worklet,aec});try{
      const ws=await openCall(h,video); output(ws,audioChunk(1));
      // Mic input before actual audio playback must not be suppressed.
      let before=micPackets(ws).length;sendMic(h,.025,1);
      assert.ok(voiced(micPackets(ws)[before]),'voice before initial audio buffer');
      h.advance(220);
      before=micPackets(ws).length;sendMic(h,.028,4);
      const during=micPackets(ws).slice(before);
      assert.ok(during.some(voiced),`no barge-in video=${video} worklet=${worklet} aec=${aec}`);
      if(aec) {assert.equal(during.length,4);assert.ok(during.every(voiced),'AEC should transmit all four frames once')}
      ws.binary({serverContent:{interrupted:true}});
      assert.equal(h.dom.get('#lvState').textContent,'Listening…');
      before=micPackets(ws).length;sendMic(h,.07,3);
      assert.equal(micPackets(ws).length-before,3);assert.ok(micPackets(ws).slice(before).every(voiced));
    }finally{h.live.end()}
  }
});

test('without AEC, quiet mic during audible playback is gated; real caller speech is recovered',async()=>{
  const h=createHarness({worklet:true});try{
    const ws=await openCall(h,false);output(ws,audioChunk(1));h.advance(230);
    sendMic(h,.0002,4);assert.equal(micPackets(ws).length,4);assert.ok(micPackets(ws).every(p=>!voiced(p)));
    sendMic(h,.028,3);assert.ok(micPackets(ws).some(voiced));
  }finally{h.live.end()}
});

test('video visemes follow actual audible clock, remain silent in gaps, and stop immediately on interruption',async()=>{
  const h=createHarness({latency:.08});try{
    const ws=await openCall(h,true);
    ws.binary({serverContent:{outputTranscription:{text:'This is a good opportunity',startOffset:'0s'}}});
    output(ws,audioChunk(.2));
    h.frame();assert.equal(h.face.visemes.at(-1)[0],0);assert.notEqual(h.face.moods.at(-1),'speaking');
    h.advance(300);h.frame();assert.ok(h.face.visemes.at(-1)[0]>.05);
    assert.equal(h.face.emotions.at(-1),'bright');assert.equal(h.face.moods.at(-1),'speaking');
    h.advance(210);h.frame();assert.equal(h.face.visemes.at(-1)[0],0);
    ws.binary({serverContent:{interrupted:true}});h.frame();assert.equal(h.face.visemes.at(-1)[0],0);
    assert.equal(h.face.moods.at(-1),'listening');
  }finally{h.live.end()}
});

test('10 ms mouth frames reflect real speech and silence; Hindi expressions and timestamps are interpreted',()=>{
  const t=createHarness().live._test,rate=24000;
  const samples=new Float32Array(rate/10);
  for(let i=0;i<rate/20;i++)samples[i]=.2*Math.sin(i*2*Math.PI*220/rate);
  const v=t.mouthFrames(samples,1,rate,{q:[],peak:-26});
  assert.equal(v.q.length,10);
  assert.ok(t.mouthAt(1.02,v).o>.05);
  assert.equal(t.mouthAt(1.08,v).o,0);
  assert.equal(t.mouthAt(1.11,v),null);
  assert.equal(t.expressionFromText('यह एक अच्छा अवसर है'),'bright');
  assert.equal(t.expressionFromText('यह चिंता की बात है'),'concerned');
  assert.equal(t.expressionCueOffset(.5,2,1),.5);
  assert.equal(t.expressionCueOffset(null,2,1.9),1.9);
  assert.equal(t.expressionCueOffset(null,0,null),0);
});

test('video final syllables remain animated until hardware output drains',async()=>{
  const h=createHarness({latency:.08});try{
    const ws=await openCall(h,true);output(ws,audioChunk(.1));
    ws.binary({serverContent:{turnComplete:true}});
    const buf=h.buffers.at(-1);
    h.advance((buf.at+buf.buffer.duration-h.fakeCtx.currentTime)*1000);
    buf.onended();h.frame();
    assert.ok(h.face.visemes.at(-1)[0]>.05);
    assert.match(h.dom.get('#lvState').textContent,/is speaking/);
    h.advance(100);await new Promise(r=>setTimeout(r,110));h.frame();
    assert.equal(h.face.visemes.at(-1)[0],0);assert.equal(h.dom.get('#lvState').textContent,'Listening…');
  }finally{h.live.end()}
});

test('both voice and video sessions receive active birth details and read fresh structured context via tools',async()=>{
  let active='native-1',profile={name:'Synthetic Native',dateOfBirth:'1992-04-12',birthTime:'08:30',birthplace:'Test City, Test State',timeZone:'Asia/Kolkata'};
  const getBirth=()=>({profile:{...profile},missingRequired:[],completeBirthDetails:true,chartAvailable:false,astrologyMode:'vedic'});
  for(const video of [false,true]){
    const h=createHarness({config:{getConversationId:()=>active,getBirthContext:getBirth,getContext:()=>JSON.stringify(getBirth()),getUserName:()=>profile.name,tools:{get_birth_context:async()=>getBirth(),get_natal_chart:async()=>({astrologyMode:'vedic',birth:getBirth(),calculatedChartContext:'Verified test chart'})}}});
    try{
      const ws=await openCall(h,video),setup=ws.sent.find(x=>x.setup).setup;
      const sys=setup.systemInstruction.parts[0].text;
      for(const value of Object.values(profile))assert.ok(sys.includes(value),value);
      const tokenBody=JSON.parse(h.requests.find(x=>String(x.url).includes('/api/realtime/token')).options.body);
      assert.equal(tokenBody.setup.systemInstruction.parts[0].text,sys);
      assert.equal(JSON.stringify(tokenBody.setup.tools),JSON.stringify(setup.tools));
      assert.doesNotThrow(()=>require('../src/ai/live-token').sessionSetup(tokenBody.setup),'token server must accept the exact setup the call sends');
      assert.ok(tokenBody.setup.inputAudioTranscription);
      assert.equal(tokenBody.setup.model,undefined);
      assert.match(sys,/CURRENT BIRTH CONTEXT/);
      assert.match(sys,/never ask again for fields already supplied/);
      assert.ok(setup.tools[0].functionDeclarations.some(x=>x.name==='get_birth_context'));
      assert.ok(setup.tools[0].functionDeclarations.some(x=>x.name==='get_natal_chart'));
      assert.ok(ws.sent.some(x=>x.clientContent&&JSON.stringify(x).includes('Do not request known fields')));
      profile.birthTime='08:45';
      ws.emit({toolCall:{functionCalls:[{id:'birth-1',name:'get_birth_context',args:{}}]}});
      await h.wait();await h.wait();
      const result=ws.sent.findLast(x=>x.toolResponse).toolResponse.functionResponses[0].response.result;
      assert.equal(result.profile.birthTime,'08:45');assert.equal(result.profile.dateOfBirth,'1992-04-12');
      ws.emit({toolCall:{functionCalls:[{id:'chart-1',name:'get_natal_chart',args:{}}]}});
      await h.wait();await h.wait();
      assert.equal(ws.sent.findLast(x=>x.toolResponse).toolResponse.functionResponses[0].response.result.calculatedChartContext,'Verified test chart');
      // A switched consultation cannot disclose a new native to an old live call.
      active='other-native';const sent=ws.sent.length;
      ws.emit({toolCall:{functionCalls:[{id:'birth-2',name:'get_birth_context',args:{}}]}});
      await h.wait();assert.equal(ws.readyState,3);assert.equal(ws.sent.length,sent);
    }finally{h.live.end();active='native-1'}
  }
});

function repairMessages(ws) {return ws.sent.filter(x=>x.clientContent&&JSON.stringify(x).includes("Finish the caller's unanswered question NOW"))}
function caller(ws,text) {ws.emit({serverContent:{inputTranscription:{text}}})}
function transcript(ws,text,complete=false){ws.emit({serverContent:{outputTranscription:{text},...(complete?{turnComplete:true}:{})}})}
function check(h,ms=1000){h.advance(ms);h.live._test.checkAnswer()}
test('waiting phrases are not substantive answers, including Hindi and Hinglish; actual answers and clarification are accepted',()=>{
  const f=createHarness().live._test.placeholderOnly;
  for(const phrase of ["I'm getting that ready.", "Sure, let me check your chart.", "I am preparing your reading. One moment.", "I’ll tell you shortly.", "Main dekh rahi hoon.", "एक मिनट। मैं देख रही हूँ।","I am getting that ready for you."])assert.equal(f(phrase),true,phrase);
  for(const phrase of ["Mercury Mahadasha is running.", "Let me check. Saturn rules your sixth house.", "What is your birth time?", "I could not calculate the chart because your birthplace is ambiguous.", "मैंने आपकी कुंडली देखी है। शनि दशा चल रही है।","You are in Saturn Antardasha until May."])assert.equal(f(phrase),false,phrase);
});

test('voice and video automatically resume a filler-only completed turn and speak the substantive continuation',async()=>{
  for(const video of [false,true]){
    const h=createHarness();try{
      const ws=await openCall(h,video);
      caller(ws,'What can you tell me about my career?');
      transcript(ws,"I'm getting that ready.");
      output(ws,audioChunk(.2));ws.emit({serverContent:{turnComplete:true}});
      check(h,1000);assert.equal(repairMessages(ws).length,0,'do not interrupt audible filler');
      h.buffers.at(-1).onended();check(h,1000);
      assert.equal(repairMessages(ws).length,1);
      assert.match(JSON.stringify(repairMessages(ws)[0]),/What can you tell me about my career/);
      transcript(ws,'I need your exact date of birth to calculate that.');
      output(ws,audioChunk(.2));ws.emit({serverContent:{turnComplete:true}});
      h.buffers.at(-1).onended();check(h,1000);
      check(h,12000);assert.equal(repairMessages(ws).length,1);
    }finally{h.live.end()}
  }
});

test('a lost post-tool answer is repaired using the actual structured result, not a repeat request',async()=>{
  for(const video of [false,true]){
    let release;const h=createHarness({config:{tools:{get_dasha:()=>new Promise(r=>{release=r})}}});
    try{
      const ws=await openCall(h,video);
      caller(ws,'Which Dasha am I running?');
      transcript(ws,"Let me check your chart.");
      output(ws,audioChunk(.1));
      ws.emit({toolCall:{functionCalls:[{id:'d1',name:'get_dasha',args:{date:'2026-12-18'}}]}});
      ws.emit({serverContent:{turnComplete:true}});
      h.buffers.at(-1).onended();await h.wait();
      check(h,12000);assert.equal(repairMessages(ws).length,0,'do not re-prompt while the tool is pending');
      release({mahadasha:{lord:'Mercury',start:'2020-01-01',end:'2037-01-01'},antardasha:{lord:'Saturn'}});
      await h.wait();await h.wait();
      const result=ws.sent.findLast(x=>x.toolResponse).toolResponse.functionResponses[0].response.result;
      assert.equal(result.mahadasha.lord,'Mercury');
      check(h,4000);assert.equal(repairMessages(ws).length,0,'allow normal post-tool generation');
      check(h,5100);
      assert.equal(repairMessages(ws).length,1);
      const message=JSON.stringify(repairMessages(ws)[0]);
      assert.match(message,/Mercury/);assert.match(message,/2037-01-01/);assert.match(message,/Saturn/);
      transcript(ws,'Your Mercury Mahadasha runs until January 2037 and Saturn Antardasha is active.',true);
      check(h,1000);check(h,12000);assert.equal(repairMessages(ws).length,1);
    }finally{h.live.end()}
  }
});

test('a normal post-tool spoken answer does not trigger recovery',async()=>{
  const h=createHarness({config:{tools:{get_dasha:async()=>({mahadasha:{lord:'Mercury'}})}}});
  try{
    const ws=await openCall(h,false);caller(ws,'What is my Mahadasha?');
    ws.emit({toolCall:{functionCalls:[{id:'d1',name:'get_dasha',args:{}}]}});await h.wait();await h.wait();
    transcript(ws,'Your Mercury Mahadasha is running.');output(ws,audioChunk(.2));
    ws.emit({serverContent:{generationComplete:true,turnComplete:true}});
    h.buffers.at(-1).onended();check(h,1000);check(h,12000);
    assert.equal(repairMessages(ws).length,0);
  }finally{h.live.end()}
});

test('watchdog handles no provider completion but does not repeat the correction indefinitely',async()=>{
  const h=createHarness();try{
    const ws=await openCall(h,false);caller(ws,'What is the ascendant?');
    transcript(ws,'One moment.');
    check(h,9100);assert.equal(repairMessages(ws).length,1);
    transcript(ws,"I'm getting that ready.",true);
    check(h,1000);check(h,12000);
    assert.equal(repairMessages(ws).length,1);
    assert.match(h.dom.get('#lvErr').textContent,/did not finish its answer/);
    caller(ws,'What is the Moon sign?');transcript(ws,'Pisces.',true);
    check(h,1000);assert.equal(h.dom.get('#lvErr').hidden,true);assert.equal(repairMessages(ws).length,1);
  }finally{h.live.end()}
});

test('interruption cancels stale follow-through; cancelled tool results never reach the next caller turn',async()=>{
  let release;const h=createHarness({config:{tools:{get_dasha:()=>new Promise(r=>{release=r})}}});try{
    const ws=await openCall(h,false);caller(ws,'What is my Mahadasha?');transcript(ws,'Let me check.');
    ws.emit({toolCall:{functionCalls:[{id:'cancel-me',name:'get_dasha',args:{}}]}});await h.wait();
    ws.emit({serverContent:{interrupted:true,inputTranscription:{text:'Actually, how are you?'}}});
    release({mahadasha:{lord:'Saturn'}});await h.wait();await h.wait();
    transcript(ws,'I am well, thank you.',true);check(h,1000);check(h,12000);
    assert.equal(ws.sent.filter(x=>x.toolResponse&&JSON.stringify(x).includes('cancel-me')).length,0);
    assert.equal(repairMessages(ws).length,0);
  }finally{h.live.end()}
});

test('large function results remain structured JSON and preserve core dasha and transit facts',()=>{
  const h=createHarness(), compact=h.live._test.compactToolResult;
  const result={predictionEvidence:{dashaLevels:[{lord:'Mercury',start:'2020-01-01'}],sources:[{title:'Parashara'}]},stellarEvidence:'x'.repeat(30000),dasha:{mahadasha:{lord:'Mercury'}},events:Array.from({length:60},(_,i)=>({planet:'Jupiter',atLocal:'2027-01-'+i}))};
  const value=compact(result);
  assert.equal(typeof value,'object');assert.equal(value.dasha.mahadasha.lord,'Mercury');
  assert.equal(value.predictionEvidence.dashaLevels[0].start,'2020-01-01');
  assert.equal(value.events[0].planet,'Jupiter');
  assert.equal(value.events.length,60);
  assert.equal(result.events.length,60);
});


test('spoken birth tool reaches live voice and video through the same audio session',async()=>{
 for(const video of [false,true]){
  const received=[],h=createHarness({config:{getBirthContext:()=>({profile:{},missingRequired:['date of birth','exact birth time','birthplace']}),tools:{save_spoken_birth_details:async(args,c)=>{received.push({args,turn:c.turn,active:c.isCurrent()});return {status:args.action==='stage'?'confirmation_required':'saved',confirmationId:'spoken-1'};}}}});
  try{
   const ws=await openCall(h,video),setup=ws.sent.find(x=>x.setup).setup;
   assert.ok(setup.tools[0].functionDeclarations.some(x=>x.name==='save_spoken_birth_details'));
   assert.match(setup.systemInstruction.parts[0].text,/SPOKEN BIRTH DETAILS/);
   caller(ws,'Mera janm 12 April 1992 subah 8:30 baje Raipur mein hua tha');
   ws.emit({toolCall:{functionCalls:[{id:'stage',name:'save_spoken_birth_details',args:{action:'stage',dateOfBirth:'1992-04-12',birthTime:'08:30',birthplace:'Raipur'}}]}});
   await h.wait();await h.wait();
   assert.equal(ws.sent.findLast(x=>x.toolResponse).toolResponse.functionResponses[0].response.result.status,'confirmation_required');
   transcript(ws,'12 April 1992, 8:30 AM, Raipur. Is that correct?',true);
   caller(ws,'Haan bilkul sahi hai');
   ws.emit({toolCall:{functionCalls:[{id:'confirm',name:'save_spoken_birth_details',args:{action:'confirm',confirmationId:'spoken-1'}}]}});
   await h.wait();await h.wait();
   assert.equal(ws.sent.findLast(x=>x.toolResponse).toolResponse.functionResponses[0].response.result.status,'saved');
   assert.equal(received.length,2);assert.ok(received[1].turn>received[0].turn);assert.ok(received.every(x=>x.active));
  }finally{h.live.end()}
 }
});

test('on a phone speaker, the astrologer\'s own echo does not cut the voice off; real speech still interrupts',async()=>{
  const h=createHarness({worklet:true,aec:true,userAgent:'Mozilla/5.0 (Linux; Android 14) Mobile Safari/537.36'});try{
    const ws=await openCall(h,false);output(ws,audioChunk(1));h.advance(230);
    let before=micPackets(ws).length;sendMic(h,.006,6);
    assert.ok(micPackets(ws).slice(before).every(p=>!voiced(p)),'echo-level sound during playback must not reach Gemini');
    before=micPackets(ws).length;sendMic(h,.08,40);
    assert.ok(micPackets(ws).slice(before).some(voiced),'clear caller speech still barges in');
  }finally{h.live.end()}
});
test('on a phone speaker, the echo tail in the gap between audio chunks of the same reply does not reach Gemini',async()=>{
  const h=createHarness({worklet:true,aec:true,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Mobile/15E148'});try{
    const ws=await openCall(h,false);output(ws,audioChunk(1));h.advance(1300); // first chunk finished, reply still generating
    let before=micPackets(ws).length;sendMic(h,.012,8);
    assert.ok(micPackets(ws).slice(before).every(p=>!voiced(p)),'echo between chunks must be gated');
    ws.binary({serverContent:{turnComplete:true}});h.advance(900);
    before=micPackets(ws).length;sendMic(h,.03,3);
    assert.ok(micPackets(ws).slice(before).some(voiced),'after the reply the caller is heard normally');
  }finally{h.live.end()}
});
test('interrupting like a person: the voice stops at once and listens; the rest of the old answer is dropped',async()=>{
  for(const ua of ['Mozilla/5.0 (Linux; Android 14) Mobile','']){
    const h=createHarness({worklet:true,aec:!ua,userAgent:ua});try{
      const ws=await openCall(h,false);output(ws,audioChunk(1));h.advance(230);
      assert.equal(h.dom.get('#lvState').textContent==='Listening…',false,'speaking before the caller cuts in');
      const before=micPackets(ws).length;sendMic(h,.09,8);
      assert.ok(micPackets(ws).slice(before).some(voiced),'caller words reach Gemini');
      if(ua){ // the phone path yields on the client at once
        assert.equal(h.dom.get('#lvState').textContent,'Listening…','stops talking and listens');
        output(ws,audioChunk(1));assert.equal(h.dom.get('#lvState').textContent,'Listening…','rest of the old answer is dropped');
      }
      ws.binary({serverContent:{interrupted:true}});assert.equal(h.dom.get('#lvState').textContent,'Listening…');
      output(ws,audioChunk(1));assert.notEqual(h.dom.get('#lvState').textContent,'Listening…','answers the caller after Gemini confirms');
    }finally{h.live.end()}
  }
});
test('voice call recommends a human astrologer on its own after a real conversation, once, and not if already shown', async()=>{
  const talk=async(h,ws,text)=>{ws.emit({serverContent:{inputTranscription:{text}}});ws.emit({serverContent:{outputTranscription:{text:'I see.'},turnComplete:true}});await h.wait();};
  const nudges=ws=>ws.sent.filter(x=>JSON.stringify(x).includes('recommend a Jeevan Niti human astrologer for the caller')).length;
  {
    const h=createHarness();
    try{
      const ws=await openCall(h,false);
      await talk(h,ws,'I lost my job last month');h.advance(30000);
      await talk(h,ws,'Will I find a new one soon?');h.advance(40000);
      await talk(h,ws,'What should I focus on?');
      await new Promise(r=>setTimeout(r,2000));await h.wait();
      assert.equal(nudges(ws),1);
      h.advance(60000);await talk(h,ws,'Thanks, anything else?');await new Promise(r=>setTimeout(r,2000));
      assert.equal(nudges(ws),1,'only once per call');
    }finally{h.live.end()}
  }
  {
    const h=createHarness();
    try{
      const ws=await openCall(h,false);
      ws.emit({toolCall:{functionCalls:[{id:'d1',name:'show_astrologers',args:{topic:'career'}}]}});await h.wait();await h.wait();
      await talk(h,ws,'I lost my job');h.advance(40000);await talk(h,ws,'When will it improve?');h.advance(40000);await talk(h,ws,'Okay');
      await new Promise(r=>setTimeout(r,2000));
      assert.equal(nudges(ws),0);
    }finally{h.live.end()}
  }
});

function fakeAvatar(){
  const a={starts:[],sent:0,skips:0,closes:0,speaking:false,ready:null,onFail:null,
    start(persona,host,opts){this.starts.push(persona);this.onFail=opts.onFail;return new Promise(r=>{this.ready=r})},
    send(samples){this.sent+=samples.length},skip(){this.skips++},close(){this.closes++}};
  return a;
}
const pcmChunk=()=>Buffer.from(new Int16Array(2400).fill(1200).buffer).toString('base64');
test('neural avatar: one voice at a time, switch only at a silence, interrupt stops it, failure falls back, hang-up closes', async()=>{
  const av=fakeAvatar();const h=createHarness({avatar:av});
  try{
    h.live.start({video:true,persona:{id:'gauri',name:'Gauri',voice:'Gacrux',gender:'female'},faceHtml:'<div class="avp"></div>'});
    for(let i=0;i<10&&!h.sockets.length;i++) await h.wait();
    const ws=h.sockets[0];ws.onopen();ws.binary({setupComplete:{}});
    assert.deepEqual(av.starts,['gauri'],'avatar starts in parallel with Gemini');
    // greeting is playing on the built-in face when the avatar becomes ready: no switch mid-sentence
    ws.emit({serverContent:{modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm;rate=24000',data:pcmChunk()}}]}}});
    av.ready(true);await h.wait();
    const mute=h.live._test.state().mute;
    assert.equal(mute.gain.value,1,'local voice stays audible until the greeting finishes');
    assert.equal(av.sent,0,'no audio forwarded before the switch');
    h.live._test.state().sources.forEach(s=>s.onended&&s.onended());h.advance(1000);await h.wait();
    assert.equal(mute.gain.value,0,'after a silence the local voice goes silent and the avatar speaks');
    ws.emit({serverContent:{modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm;rate=24000',data:pcmChunk()}}]}}});
    assert.ok(av.sent>0,'Gemini audio is forwarded to the avatar');
    h.live._test.stop();
    assert.ok(av.skips>=1,'interruption stops the avatar');
    av.onFail('socket closed');
    assert.equal(mute.gain.value,1,'avatar failure: local voice comes back, call continues');
    assert.equal(h.live._test.state().active,true);
  }finally{h.live.end()}
  assert.ok(av.closes>=1,'hang-up closes the avatar session');
});
test('neural avatar off or unavailable: call behaves exactly as before', async()=>{
  const av=fakeAvatar();const h=createHarness({avatar:av});
  try{
    h.live.start({video:true,persona:{id:'dev',name:'Acharya Dev',voice:'Algenib',gender:'male'},faceHtml:'<div class="avp"></div>'});
    for(let i=0;i<10&&!h.sockets.length;i++) await h.wait();
    const ws=h.sockets[0];ws.onopen();ws.binary({setupComplete:{}});
    av.ready(false);await h.wait();
    ws.emit({serverContent:{modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm;rate=24000',data:pcmChunk()}}]}}});
    assert.equal(h.live._test.state().mute.gain.value,1);assert.equal(av.sent,0);
  }finally{h.live.end()}
});
