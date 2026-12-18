"""Browser replay evaluation. The word matcher sees only mouth pixels."""
import base64, io, json,sys
from pathlib import Path
from PIL import Image
import numpy as np
from scipy.spatial.distance import cdist

def read(name):
    id='gauri' if 'gauri' in name else 'dev'
    clips=json.load(open(id+'.json'))
    meta=json.load(open('drishti/faces/landmarks.json'))[id]['mouth']
    x,y=round(512*meta['cx']),round(512*meta['lipY'])
    times=[]; frames=[]; signals=[]; crops=[]; buffers=[]; bytes_=[]
    with open(name+'.log','rb') as log:
        for line in log:
            if line.startswith(b'js: BUFFER '):
                buffers.append(list(map(float,line.split()[2:])))
            if not line.startswith(b'js: JPEG '):continue
            _,_,info,b=line.split()
            t,frame,heard,data,wall=json.loads(info)
            image=base64.b64decode(b)
            patch=Image.open(io.BytesIO(image)).crop((x-42,y-19,x+42,y+23))
            crops.append(np.asarray(patch))
            times.append(heard);signals.append(data);frames.append(frame);bytes_.append(image)
    ts=np.array(times)
    audio=np.array(buffers)
    print(name,'samples',len(ts),'render fps',round((frames[-1]-frames[0])/(ts[-1]-ts[0]),2),'capture fps',round(len(ts)/(ts[-1]-ts[0]),2),'largest schedule gap ms',round(np.max(np.diff(audio[:,0])-audio[:-1,1])*1000,2))
    return ts,clips,np.array(crops),signals,bytes_

def match(a,b):
    # Normalize both clips to the same length to remove the duration cue.
    def uniform(x):return x[np.rint(np.linspace(0,len(x)-1,16)).astype(int)]
    distances=cdist(uniform(a),uniform(b))
    cost=np.full((17,17),np.inf);cost[0,0]=0
    for i in range(16):
        for j in range(max(0,i-3),min(16,i+4)):
            cost[i+1,j+1]=distances[i,j]+min(cost[i,j],cost[i+1,j],cost[i,j+1])
    return cost[-1,-1]

def score(name):
    t,clips,crops,signals,_=read(name)
    pixels=crops[:,5:-4,4:-4].astype(float).reshape(len(t),-1)
    def region(c):return pixels[(t>=c['start']) & (t<c['end'])]
    refs={c['txt']:region(c) for c in clips if c['kind']=='reference'}
    guesses=[]
    for c in clips[:6]:
        choice=min(refs,key=lambda ref:match(region(c),refs[ref]))
        guesses.append((c['txt'],choice))
    print('visual',sum(g==p for g,p in guesses),guesses)
    # Pixel motion peaks nearest independently labelled broad vowel onsets
    # following a lip seal. Exclude short vowels and uncertain onset pairs.
    rms=np.sqrt(np.mean(np.diff(pixels,axis=0)**2,axis=1))
    offsets=[]
    for c in clips:
        if c['kind']=='reference':continue
        for (prev,phone),(on,vowel),(end,_) in zip(c['ph'],c['ph'][1:],c['ph'][2:]):
            if phone not in ('m','p','p#','b','b#') or vowel not in ('a:','A:','i','i:','u:','e:','E:','a~','aI','aU','@','a#','V','O:') or end-on<55:continue
            target=c['start']+on/1000
            # Require visible change (RMS >= 5 RGB levels) and a local peak.
            candidates=np.where((abs(t[1:]-target)<.120)&(rms>=5))[0]
            if not len(candidates): offsets.append(None);continue
            j=candidates[np.argmax(rms[candidates])]
            offsets.append(round(float(t[j+1]-target)*1000,1))
    valid=np.array([x for x in offsets if x is not None])
    print('seal releases',len(valid),'/',len(offsets),'median signed/absolute ms',np.median(valid),np.median(abs(valid)),'visible change offsets',offsets)
    if 'drishti' in name:
        # Compare phone groups with held-out synthesis labels in connected speech.
        sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"scripts/articulation"))
        from train import espeak,names,dips
        groups={p:names[i] for i,phones in enumerate(espeak) for p in phones.split()}
        for kind in ['hi','en-us','mixed']:
            results=[]
            for c in clips:
                if (c['kind']=='dialog' and c['lang']==kind) or (kind==c['kind']=='mixed'):
                    for (at,p),(end,_) in zip(c['ph'],c['ph'][1:]):
                        if p.startswith('_') or end-at<40:continue
                        truth=names[dips[p][0]] if p in dips else groups.get(p)
                        if not truth:continue
                        j=np.argmin(abs(t-c['start']-(at+end)*.0005))
                        results.append((truth,signals[j][3]))
            print(kind,'nearest rendered phone midpoint',sum(a==b for a,b in results),'/',len(results))
    montage=Image.new('RGB',(12*84,6*42))
    for k,c in enumerate(clips[:6]):
        for i,j in enumerate(np.searchsorted(t,np.linspace(c['start'],c['end'],12))):
            montage.paste(Image.fromarray(crops[j]),(84*i,42*k))
    montage.save(name+'-review.png')
if __name__=='__main__':
    for s in sys.argv[1:]:score(s)
