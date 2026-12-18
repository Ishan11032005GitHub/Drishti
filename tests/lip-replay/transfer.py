"""Use the other avatar's neutral-subtracted pixels for all word templates."""
from score import read,match
import numpy as np

def examples(name):
    t,clips,crops,_,_=read(name)
    # Align using each avatar's own lip landmark. Suppress the stationary
    # texture of skin, beard and lipstick using the first 200 ms of silence.
    pixels=crops[:,5:-4,4:-4].astype(float).reshape(len(t),-1)
    motion=pixels-np.mean(pixels[t<.2],axis=0)
    def region(c):return motion[(t>=c['start'])&(t<c['end'])]
    return {kind:{c['txt']:region(c) for c in clips if c['kind']==kind}
            for kind in ('reference','challenge')}

for prefix in ['base','drishti']:
    dev,gauri=[examples(prefix+id) for id in ('dev','gauri')]
    for name,a,b in [('dev',dev,gauri),('gauri',gauri,dev)]:
        refs=b['reference']
        pairs=[(word,min(refs,key=lambda ref:match(query,refs[ref])))
               for word,query in a['challenge'].items()]
        print(name,'cross-portrait',sum(x==y for x,y in pairs),pairs)
