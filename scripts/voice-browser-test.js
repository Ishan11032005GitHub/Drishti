const endpoint=process.argv[2]||'http://127.0.0.1:9333';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function main(){
  let pages=[];
  for(let attempt=0;attempt<20;attempt++){
    try{pages=await fetch(`${endpoint}/json`).then(response=>response.json());if(pages.length)break}catch{}
    await sleep(250);
  }
  const page=pages.find(item=>item.type==='page'&&item.url.includes('localhost:8081'));
  if(!page)throw Error('Drishti page was not exposed by the diagnostic browser');
  const socket=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject});
  let id=0;
  const pending=new Map();
  socket.onmessage=event=>{const message=JSON.parse(event.data);if(message.id&&pending.has(message.id)){pending.get(message.id)(message);pending.delete(message.id)}};
  const send=(method,params={})=>new Promise(resolve=>{const callId=++id;pending.set(callId,resolve);socket.send(JSON.stringify({id:callId,method,params}))});
  const evaluate=async expression=>(await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true})).result?.result?.value;
  await send('Runtime.enable');
  const before=await evaluate(`(async()=>({secureContext:isSecureContext,recognition:Boolean(window.SpeechRecognition||window.webkitSpeechRecognition),mediaDevices:Boolean(navigator.mediaDevices?.getUserMedia),permission:await navigator.permissions.query({name:'microphone'}).then(x=>x.state).catch(e=>e.name),button:document.querySelector('#voiceAgentToggle')?.textContent,status:document.querySelector('#voiceStatus')?.textContent}))()`);
  await evaluate(`document.querySelector('#voiceAgentToggle').click()`);
  await sleep(1800);
  const after=await evaluate(`({button:document.querySelector('#voiceAgentToggle')?.textContent,status:document.querySelector('#voiceStatus')?.textContent,disabled:document.querySelector('#voiceAgentToggle')?.disabled})`);
  socket.close();
  process.stdout.write(JSON.stringify({before,after},null,2));
}
main().catch(error=>{console.error(error.stack||error);process.exit(1)});
