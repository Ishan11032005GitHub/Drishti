from ctypes import *
import numpy as np, os, json, random
fl=CDLL('libflite.so.1',RTLD_GLOBAL);fl.flite_init()
for m in ['usenglish','cmulex']:CDLL('libflite_'+m+'.so.1',RTLD_GLOBAL)
P=c_void_p;S=c_char_p
class Wave(Structure):_fields_=[('type',S),('rate',c_int),('n',c_int),('channels',c_int),('data',POINTER(c_short))]
def fn(name,r,args,lib=fl):
 f=getattr(lib,name);f.restype=r;f.argtypes=args;return f
synth=fn('flite_synth_text',P,[S,P]);rel=fn('utt_relation',P,[P,S]);head=fn('relation_head',P,[P]);nxt=fn('item_next',P,[P]);feat=fn('item_feat_string',S,[P,S]);num=fn('item_feat_float',c_float,[P,S]);wave=fn('utt_wave',POINTER(Wave),[P]);delete=fn('delete_utterance',None,[P])
voices={}
def say(voice,txt):
 if voice not in voices:voices[voice]=fn('register_cmu_us_'+voice,P,[S],CDLL('libflite_cmu_us_'+voice+'.so.1'))(None)
 u=synth(txt.encode(),voices[voice]); w=wave(u).contents; pcm=np.ctypeslib.as_array(w.data,(w.n,)).copy();rate=w.rate;ph=[];item=head(rel(u,b'Segment'));ts=0
 while item:
  ph.append([round(ts*1000),feat(item,b'name').decode().upper()]);ts=num(item,b'end');item=nxt(item)
 delete(u);return pcm,dict(rate=rate,ph=ph,txt=txt)
if __name__=='__main__':
 for voice in ['rms','awb','kal16','slt']:
  a,b=say(voice,"hello moon five mama");print(voice,len(a),b,flush=True)
 random.seed(14)
 if os.path.exists('words.json'):
  words=json.load(open('words.json'))
  for i in range(310):
   txt=' '.join(random.choices(words,k=13));a,b=say(['rms','awb','kal16','slt'][i%4],txt)
   a.tofile('train/f%d.pcm'%i);json.dump(b,open('train/f%d.json'%i,'w'))
