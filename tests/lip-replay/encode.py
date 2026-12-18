"""Assemble the browser captures at their Web Audio presentation times."""
import sys,subprocess,os,json,base64
from pathlib import Path
def video(prefix,id):
    path=prefix+id
    frames=[]
    with open(path+'.log','rb') as f:
        for line in f:
            if line.startswith(b'js: JPEG '):
                _,_,metadata,data=line.split()
                frames.append((json.loads(metadata)[2],base64.b64decode(data)))
    assert len(frames)>650
    proc=subprocess.Popen(['ffmpeg','-v','error','-y','-threads','2','-f','image2pipe','-framerate','30','-vcodec','mjpeg','-i','-','-pix_fmt','yuv420p','-threads','2','-vcodec','libx264','-crf','14','-preset','veryfast',path+'.mp4'],stdin=subprocess.PIPE)
    j=0
    for i in range(870):
        while j+1<len(frames) and abs(frames[j+1][0]-i/30)<abs(frames[j][0]-i/30):j+=1
        proc.stdin.write(frames[j][1])
    proc.stdin.close()
    assert proc.wait()==0
def merge(id):
    name='Acharya Dev' if id=='dev' else 'Gauri'
    def label(x,y,txt,size=18):
        return f"drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf:text='{txt}':x={x}:y={y}:fontcolor=white:fontsize={size}"
    layers='[0:v][1:v]hstack,pad=1024:560:0:48:color=0x181523,'+label(18,13,name+'    /    Before',19)+','+label(530,13,name+'    /    After',19)+'[out]'
    subprocess.run(['ffmpeg','-y','-v','error','-i','base'+id+'.mp4','-i','drishti'+id+'.mp4','-i',id+'.wav','-filter_complex',layers,'-map','[out]','-map','2:a','-threads','2','-c:v','libx264','-crf','16','-preset','veryfast','-c:a','aac','-b:a','96k','-movflags','+faststart','Drishti-'+id+'-comparison.mp4'],check=True)
for id in sys.argv[1:]:
    for prefix in ['drishti','base']:
        if not Path(prefix+id+'.mp4').exists():video(prefix,id)
    merge(id)
if Path('drishtigauri.mp4').exists() and Path('drishtidev.mp4').exists():
    subprocess.run(['ffmpeg','-y','-v','error','-i','drishtidev.mp4','-i','drishtigauri.mp4','-filter_complex','[0:v]trim=duration=4.55,setpts=PTS-STARTPTS[a];[1:v]trim=duration=4.55,setpts=PTS-STARTPTS[b];[a][b]concat=n=2:v=1:a=0[out]','-map','[out]','-an','-threads','2','-vcodec','libx264','-crf','14','-movflags','+faststart','Drishti-muted.mp4'],check=True)
