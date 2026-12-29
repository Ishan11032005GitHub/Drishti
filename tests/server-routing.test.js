const test=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {server,platformReady}=require('../server');

function request(port,path,body){return new Promise((resolve,reject)=>{const req=http.request({host:'127.0.0.1',port,path,method:'POST',headers:{'Content-Type':'application/json'}},res=>{let text='';res.setEncoding('utf8');res.on('data',chunk=>text+=chunk);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(text)}))});req.on('error',reject);req.end(JSON.stringify(body))})}

test('unconfigured semantic consultation and account storage fail with clear API responses',async()=>{
  await platformReady;
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  try{const port=server.address().port,result=await request(port,'/api/consult',{message:'Tell me about my married life'}),account=await request(port,'/api/auth/register',{email:'person@example.com',password:'correct horse battery staple'});assert.equal(result.status,503);assert.equal(result.body.code,'SEMANTIC_REASONING_NOT_CONFIGURED');assert.match(result.body.error,/GEMINI_API_KEY/);assert.equal(account.status,503);assert.equal(account.body.code,'ACCOUNT_STORAGE_NOT_CONFIGURED');assert.match(account.body.error,/browser can still save chats locally/);await new Promise(resolve=>setTimeout(resolve,25));assert.equal(server.listening,true)}finally{await new Promise(resolve=>server.close(resolve))}
});

test('duplicate server startup has a friendly EADDRINUSE handler',()=>{const fs=require('node:fs'),path=require('node:path'),source=fs.readFileSync(path.resolve(__dirname,'..','server.js'),'utf8');assert.match(source,/error\.code\s*===\s*["']EADDRINUSE["']/);assert.match(source,/Drishti is already running/);assert.match(source,/server\.on\(["']error["']/)});

test('a referral request cannot bypass the normal consultation service', async()=>{
  await platformReady;
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try {
    const response=await request(server.address().port,'/api/consult',{message:'Recommend a human astrologer for a job'});
    assert.equal(response.status,503);
    assert.equal(response.body.code,'SEMANTIC_REASONING_NOT_CONFIGURED');
  } finally { await new Promise(resolve=>server.close(resolve)); }
});
