"""Offline neural pose atlas builder. Never runs on the Render server.
Usage: python generate.py --models /path/to/verified-models --faces /path/to/faces
Requires Pillow, numpy, onnxruntime. Source portraits and model files stay local.
"""
import argparse, hashlib, json, time
from pathlib import Path
import numpy as np
import onnxruntime as ort
from PIL import Image

AXES="1x 1y 1z 2x 2y 2z 3y 5x 5y 5z 6y 6z 11x 11y 13y 14x 14y 15x 15y 16x 16y 17x 17y 17z 19x 19y 19z 20x 20y 20z".split()
MOODS={"neutral":(0,0,0),"warm":(.15,.04,0),"bright":(.25,.08,.05),"concerned":(-.08,.12,0),"serious":(0,-.07,.035),"curious":(0,.16,0)}
# open, spread/round, teeth; final column is the closed-mouth blink.
MOUTHS=[(0,0,0),(.38,0,0),(.9,0,0),(.75,1,0),(.75,-1,0),(.55,0,1),(0,0,0)]
HASHES={"appearance.onnx":"d070afccca7f528ffb0ef5052b21588b42225a996661833f7bdede562d1ab921","generator.onnx":"335f98b44e5fab3577b15c3ec53eddd39be228f072d98d7ce11232bcf1c42afd"}
SIZE=256
def crop_for(lm,w,h):
    a,b=lm["eyes"]
    d=np.hypot((b["cx"]-a["cx"])*w,(b["cy"]-a["cy"])*h)
    side=min(w,h,max(d*3.8,(lm["mouth"]["chin"]-(a["cy"]+b["cy"])/2)*h*2.05))
    cx=(a["cx"]+b["cx"])*w/2;cy=(a["cy"]+b["cy"])*h/2+d*.57
    return dict(x=float(np.clip(cx-side/2,0,w-side)),y=float(np.clip(cy-side/2,0,h-side)),side=float(side))
def vector(mood, mouth, blink):
    e=np.zeros((1,30),np.float32)
    def add(k,v):e[0,AXES.index(k)]+=v
    smile,brow,squint=MOODS[mood];o,w,f=mouth
    add("14y",-smile);add("17z",-smile*.35);add("2y",-brow);add("1x",-brow*.3)
    add("19y",o*.37);add("20y",-o*.25);add("17z",o*(.08+w*.04 if w>=0 else w*.16))
    add("14y",-o*max(0,w)*.18);add("20z",o*max(0,-w)*.14);add("19z",f*.11);add("20y",-f*.06)
    close=max(.78 if blink else 0,squint)
    for k,v in [("11y",close),("13y",-close*.65),("15y",close),("16y",-close*.65)]:add(k,v)
    return np.clip(e,-.9,.9)
def generate(models, faces, out, ids):
    for name,digest in HASHES.items():
        if hashlib.sha256((models/name).read_bytes()).hexdigest()!=digest:raise ValueError("Model checksum mismatch: "+name)
    opts=ort.SessionOptions();opts.intra_op_num_threads=4;opts.inter_op_num_threads=1
    a=ort.InferenceSession(str(models/"appearance.onnx"),opts,providers=["CPUExecutionProvider"])
    g=ort.InferenceSession(str(models/"generator.onnx"),opts,providers=["CPUExecutionProvider"])
    landmarks=json.loads((faces/"landmarks.json").read_text())
    out.mkdir(parents=True,exist_ok=True)
    for id in ids:
        source=faces/(id+".webp")
        im=Image.open(source).convert("RGB");w,h=im.size
        c=crop_for(landmarks[id],w,h);x,y,s=c["x"],c["y"],c["side"]
        crop=im.transform((SIZE,SIZE),Image.Transform.EXTENT,(x,y,x+s,y+s),Image.Resampling.BICUBIC)
        rgb=np.ascontiguousarray(np.asarray(crop,dtype=np.float32).transpose(2,0,1)[None]/255)
        f=a.run(None,{"img":rgb})[0]
        atlas=Image.new("RGB",(SIZE*len(MOUTHS),SIZE*len(MOODS)))
        for row,mood in enumerate(MOODS):
            start=time.monotonic()
            for col,mouth in enumerate(MOUTHS):
                r=g.run(None,{"input_rgb":rgb,"feature_3d":f,"pose_control_vector":np.zeros((1,3),np.float32),"expression_control_vector":vector(mood,mouth,col==6)})[0]
                if r.shape!=(1,3,SIZE,SIZE) or not np.isfinite(r).all():raise ValueError("Invalid model output")
                patch=Image.fromarray((np.clip(r[0].transpose(1,2,0),0,1)*255).round().astype(np.uint8))
                atlas.paste(patch,(col*SIZE,row*SIZE))
            print(id,mood,"seconds",round(time.monotonic()-start,2),flush=True)
        atlas.save(out/(id+".webp"),quality=91,method=6)
        (out/(id+".json")).write_text(json.dumps({"version":1,"id":id,"sourceSha256":hashlib.sha256(source.read_bytes()).hexdigest(),"width":w,"height":h,"crop":c,"tile":SIZE,"moods":list(MOODS),"columns":len(MOUTHS),"modelSha256":HASHES["generator.onnx"]},indent=2)+"\n")
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--models",type=Path,required=True);p.add_argument("--faces",type=Path,required=True);p.add_argument("--out",type=Path,required=True);p.add_argument("--ids",nargs="+",default=["dev","gauri"]);a=p.parse_args();generate(a.models,a.faces,a.out,a.ids)
