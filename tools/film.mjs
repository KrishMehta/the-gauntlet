/** Encode a live recording from tests/playability/realtime.mjs.
 * Match compositor timestamps to the recorded graph, without advancing
 * gameplay, resimulating frames, adding UI or generating intermediate frames.
 */
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,readFileSync,symlinkSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join,resolve} from 'node:path'

const [name,edit='full',out='showcase']=process.argv.slice(2)
assert.ok(name&&['full','short','share','riders'].includes(edit))
const short=edit!=='full',share=edit==='share'
const riders=edit==='riders'
const base=resolve('.work/timing',name)
const {frames,stamps,start,capture,screen,mode,cast}=JSON.parse(readFileSync(base+'.json'))
assert.equal(screen,'results')
assert.equal(mode,'presentation')
if(riders)assert.ok(cast?.bonus,'Record a run with FILM_RIDERS=1 first')
assert.ok(stamps.length>900&&Math.abs(capture.driftMs)<350)
const fps=60
const drift=(capture.endMs-start.startMs)/capture.durationMs
const duration=capture.durationMs/1000
const clock=tick=>(tick-start.startMs)/1000/drift
const at=(test,desc)=>{
  const f=frames.find(test)
  assert.ok(f,desc+' is absent')
  return clock(f[0])
}
const onset=phase=>at(f=>f[1]===phase,phase)
const here=obstacle=>at(f=>f[1]==='play'&&f[2]===obstacle,obstacle)
const inGame=onset('play'),cinema=onset('cinema')
const wheelExit=here('Switchback'),orb=here('Hanging Spheres'),bar=here('Swinging Bars')
const spin=here('Spinning Posts'),chimney=here('Chimney'),ramp=here('Final Ramp')
const title=cast?clock(cast.title):0
const clips=riders?[
  [.12,clock(cast.lockEnd)], [inGame+2.63,inGame+4.75], [orb+1.62,orb+4.77],
  [ramp+2.39,cinema+.46], [cinema+5.82,duration-.11]
]:short?[
  [title+.33,Math.min(inGame-.13,title+2.61)], [inGame+.82,inGame+5.75],
  [wheelExit-2.4,wheelExit+.31], [orb+.86,orb+4.91],
  [bar+.89,bar+5.74], [spin+.39,spin+2.33],
  [chimney+.97,chimney+3.58], [ramp+2.24,cinema+.03],
  [cinema+2.72,cinema+10.30]
]:[[title,cast?clock(cast.scoreEnd):duration]]
const dir=mkdtempSync(base+'-encode-')
const frameName=id=>String(id).padStart(5,'0')+'.jpg'
const times=stamps.map(t=>clock(1000*t-start.timeOrigin))
let previous=-1,pointer=0,total=0,duplicates=0
const filters=[],fade=.096
const sec=x=>x.toFixed(7)
for(const [j,[from,end]] of clips.entries()){
  assert.ok(end>from&&end<=duration)
  const count=Math.floor((end-from)*fps)
  for(let k=0;k<count;k++){
    const now=from+k/fps
    while(pointer<times.length-1&&Math.abs(times[pointer+1]-now)<=Math.abs(times[pointer]-now))pointer++
    if(previous===pointer)duplicates++
    symlinkSync(join(base+'-frames',frameName(pointer)),join(dir,frameName(total++)))
    previous=pointer
  }
  const stop=from+count/fps+(j<clips.length-1?fade:0)
  const label=j?'part':'audio'
  filters.push('[1:a]atrim=start='+sec(from)+':end='+sec(stop)+',asetpts=PTS-STARTPTS['+label+j+']')
  if(j)filters.push('[audio'+(j-1)+'][part'+j+']acrossfade=d='+fade+':c1=tri:c2=tri[audio'+j+']')
}
filters.push('[audio'+(clips.length-1)+']afade=in:d=0.19,afade=out:st='+sec(total/fps-.61)+':d=0.6[mix]')
const target=resolve(out,riders?'riders.mp4':share?'the-gauntlet-share.mp4':short?'the-gauntlet.mp4':'presentation-day.mp4')
mkdirSync(resolve(out),{recursive:true})
console.log('Compositor frames',stamps.length,'Output',total,'duration',sec(total/fps),'repeated',duplicates)
console.log('In order',clips.map(pair=>pair.map(x=>+x.toFixed(3))))
execFileSync('ffmpeg',['-v','error','-nostdin','-y','-framerate',String(fps),'-i',join(dir,'%05d.jpg'),'-i',base+'.wav',
  '-filter_complex',filters.join(';'),'-map','0:v:0','-map','[mix]',
  '-c:v','libx264','-preset',process.env.PRESET||'medium','-crf',process.env.CRF||(share?'22':short?'20':'18'),'-threads',process.env.THREADS||'8',
  '-vf','scale='+(share?'1280:720:flags=lanczos':'iw:ih')+':in_color_matrix=bt601:out_color_matrix=bt709:in_range=full:out_range=tv,format=yuv420p',
  '-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-movflags','+faststart',
  '-c:a','aac','-b:a','192k','-shortest','-metadata','title=The Gauntlet | '+(riders?'The eleven riders':short?'The five ascents':'Presentation Day'),
  '-metadata','comment=Gameplay captured in the browser. Alpine terrain adapted from swissALTI3D, ©swisstopo. Full credits in game.',
  target],{stdio:'inherit'})
console.log(target)
