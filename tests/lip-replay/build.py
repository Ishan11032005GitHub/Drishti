import wave,json,base64,pathlib
for target in ['base','drishti']:
 for id in ['dev','gauri']:
  audio=wave.open(id+'.wav','r')
  files=['faces/landmarks.json','faces/atlas/'+id+'.json']
  metadata={p:json.load(open(target+'/'+p)) for p in files}
  packets=[]
  while chunk:=audio.readframes(2400):packets.append(base64.b64encode(chunk).decode())
  replay=dict(id=id,metadata=metadata,packets=packets,before=target=='base')
  js=['faces/speech-weights','faces/articulation'] if target!='base' else []
  js+=['live-voice','talking-face','faces/neural-portrait','faces/atlas-portrait']
  page='<!doctype html><meta charset="UTF-8"><base href="./'+target+'/"><link rel="stylesheet" href="live-voice.css"><body>'+''.join(f'<script src="{p}.js"></script>' for p in js)+'<script>window.replay='+json.dumps(replay)+';\n'+pathlib.Path(__file__).with_name("replay.js").open().read()+'</script>'
  open(target+id+'.html','w').write(page)
