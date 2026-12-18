/* Neural portrait inference, exclusively in a dedicated browser worker.
 * Inputs: RGB portrait crop and pose/expression vectors. Outputs: generated RGB.
 * No audio, consultation state, microphone or user-provided content. */
const RUNTIME="https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/";
const ASSETS=[
  {url:"https://huggingface.co/warmshao/FasterLivePortrait/resolve/546090197de915e0b2dabcffb870471b8023c6b6/liveportrait_onnx/appearance_feature_extractor.onnx",sha:"d070afccca7f528ffb0ef5052b21588b42225a996661833f7bdede562d1ab921"},
  {url:"https://huggingface.co/slperez/LP-Distilled0.1-ONNX/resolve/cd9c2c31302107cf490be36320f9e16b2b722e9f/LP-Distilled0.1.onnx",sha:"335f98b44e5fab3577b15c3ec53eddd39be228f072d98d7ce11232bcf1c42afd"}
];
let ort, source, feature, generator, phase="new";
async function verifiedModel(asset) {
  const response=await fetch(asset.url,{credentials:"omit",referrerPolicy:"no-referrer"});
  if(!response.ok) throw new Error("Model download failed: "+response.status);
  const bytes=await response.arrayBuffer();
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
  if(digest!==asset.sha) throw new Error("Portrait model checksum mismatch");
  return bytes;
}
async function initialize(rgb) {
  if(!(rgb instanceof Float32Array)||rgb.length!==3*256*256) throw new Error("Bad portrait input");
  if(!navigator.gpu) throw new Error("WebGPU unavailable; original portrait retained");
  self.postMessage({type:"stage",stage:"runtime"});
  ort=await import(RUNTIME+"ort.webgpu.min.mjs");
  ort.env.wasm.wasmPaths=RUNTIME;
  ort.env.wasm.numThreads=1; ort.env.wasm.proxy=false;
  const options={executionProviders:["webgpu","wasm"],graphOptimizationLevel:"disabled"};
  self.postMessage({type:"stage",stage:"appearance"});
  const appearance=await ort.InferenceSession.create(await verifiedModel(ASSETS[0]),options);
  try {
    source=new ort.Tensor("float32",rgb,[1,3,256,256]);
    const out=await appearance.run({img:source});
    const tensor=out.output;
    if(!tensor||tensor.dims.join(",")!=="1,32,16,64,64") throw new Error("Bad appearance feature shape");
    feature=new ort.Tensor("float32",Float32Array.from(tensor.data),tensor.dims);
    tensor.dispose();
  } finally {await appearance.release();}
  self.postMessage({type:"stage",stage:"generator"});
  generator=await ort.InferenceSession.create(await verifiedModel(ASSETS[1]),options);
  const names=["feature_3d","pose_control_vector","input_rgb","expression_control_vector"];
  if(names.some(n=>!generator.inputNames.includes(n))||!generator.outputNames.includes("rgb")) throw new Error("Unexpected model contract");
}
async function render(pose,exp) {
  if(!(pose instanceof Float32Array)||pose.length!==3||!(exp instanceof Float32Array)||exp.length!==30) throw new Error("Bad face controls");
  const p=new ort.Tensor("float32",pose,[1,3]), e=new ort.Tensor("float32",exp,[1,30]);
  let tensor;
  try {
    const outputs=await generator.run({feature_3d:feature,pose_control_vector:p,input_rgb:source,expression_control_vector:e});
    tensor=outputs.rgb;
    if(!tensor||tensor.dims.join(",")!=="1,3,256,256") throw new Error("Bad generated frame shape");
    const rgb=tensor.data, plane=256*256, rgba=new Uint8ClampedArray(plane*4);
    if(rgb.length!==plane*3) throw new Error("Bad generated pixel count");
    for(let i=0;i<plane;i++){
      if(!Number.isFinite(rgb[i])||!Number.isFinite(rgb[plane+i])||!Number.isFinite(rgb[2*plane+i])) throw new Error("Non-finite model output");
      rgba[i*4]=rgb[i]*255;rgba[i*4+1]=rgb[plane+i]*255;rgba[i*4+2]=rgb[2*plane+i]*255;rgba[i*4+3]=255;
    }
    return rgba;
  } finally {p.dispose();e.dispose();if(tensor)tensor.dispose();}
}
self.onmessage=async ({data})=>{
  try {
    if(data.type==="init"&&phase==="new"){
      phase="loading";await initialize(data.rgb);
      self.postMessage({type:"stage",stage:"first-frame"});
      const start=performance.now();
      const rgba=await render(new Float32Array(3),new Float32Array(30));
      phase="ready";self.postMessage({type:"ready",rgba,warmupMs:performance.now()-start},[rgba.buffer]);
    }else if(data.type==="frame"&&phase==="ready"){
      phase="rendering";const rgba=await render(data.pose,data.exp);phase="ready";
      self.postMessage({type:"frame",rgba},[rgba.buffer]);
    }
  } catch(error){phase="failed";self.postMessage({type:"error",message:error.message||String(error)});}
};
