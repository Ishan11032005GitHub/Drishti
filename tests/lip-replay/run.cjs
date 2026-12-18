// Run from an isolated comparison directory containing the generated HTML.
const fs=require("node:fs");
const path=require("node:path");
const {pathToFileURL}=require("node:url");
const {chromium}=require(require.resolve("playwright",{paths:[process.cwd()]}));

(async()=>{
  const browser=await chromium.launch({args:["--autoplay-policy=no-user-gesture-required","--allow-file-access-from-files"]});
  try {
    for(const name of ["basedev","basegauri","drishtidev","drishtigauri"]){
      const page=await browser.newPage();
      const log=fs.createWriteStream(name+".log");
      try {
        const ready=new Promise((resolve,reject)=>{
          page.on("pageerror",reject);
          page.on("console",message=>{
            const line=message.text();
            log.write("js: "+line+"\n");
            if(line==="SAVED")resolve();
          });
          page.once("crash",()=>reject(Error("Chromium crashed")));
        });
        await page.goto(pathToFileURL(path.resolve(name+".html")).href);
        let timer;
        try {
          await Promise.race([ready,new Promise((_,reject)=>{
            timer=setTimeout(()=>reject(Error("Replay timed out: "+name)),90000);
          })]);
        }finally{clearTimeout(timer);}
      }finally{
        await page.close();
        await new Promise(resolve=>log.end(resolve));
      }
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
