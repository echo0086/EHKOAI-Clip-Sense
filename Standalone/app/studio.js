import {Editor} from './editor.js'
import {schedule,cancelClip,targetSeconds,chooseBuffer} from './timing.js'
import {Detector} from './detect.js'
import {loadModel} from './model.js'
const video=document.querySelector('video'),canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d',{alpha:false})
const worker=data=>window.desktopWorker({...data,to:'worker'})
let current,model
function stop(){
 const s=current
 current=null
 if(!s)return
 s.editor?.clear()
 cancelClip(s)
 clearInterval(s.draw);clearInterval(s.timer)
 for(const r of s.buffers)if(r.rec.state!=='inactive')r.rec.stop()
 for(const stream of [s.output,s.media])stream?.getTracks().forEach(t=>t.stop())
 if(s.capture){s.capture.port.onmessage=null;s.capture.port.close();s.capture.disconnect()}
 s.audio?.close();video.srcObject=null
 ctx.clearRect(0,0,1280,720)
}
function fail(s,error){
 if(current!==s)return
 stop();worker({cmd:'ended',error})
}
function longBuffer(s){
 const policy=s.queue||s.state.pending?s.candidate:s
 return policy.adaptive||policy.delay===30
}
function roll(s){
 const rec=new MediaRecorder(s.output,{mimeType:'video/webm;codecs=vp8,opus',videoBitsPerSecond:3200000})
 const r={rec,time:Date.now(),chunks:[]}
 rec.ondataavailable=e=>{if(e.data.size)r.chunks.push(e.data)}
 rec.onstop=async()=>{
  if(!r.name)return
  const blob=new Blob(r.chunks,{type:'video/webm'})

  try{
   if(!blob.size)throw Error('Empty video. Check the player.')
   const response=await worker({cmd:'download',file:r.name,blob})
   if(!response?.id)throw Error(response?.error||'Download failed')
   s.state.count++;s.state.note='Last clip · '+r.item.title
   await remember(s,r.item)
  }catch(e){s.state.note=e.message}

 }
 rec.onerror=()=>fail(s,'Video encoder stopped. Restart capture.')
 rec.start(1000);s.buffers.push(r)
 while(s.buffers.length>(longBuffer(s)?6:3)&&!s.state.pending)s.buffers.shift().rec.stop()
}
async function remember(s,item){
 s.recent.unshift(item.title);s.recent.splice(12)
 await worker({cmd:'record',item})
}
async function post(s,reason){
 if(current!==s||!s.rect||s.state.pending||Date.now()-s.lastPost<40000)return
 const c=s.candidate
 const epoch=s.editor.generation
 s.state.pending=true;s.state.note='Reviewing highlight…'
 try{
  c.duration=targetSeconds(c)
  const decision=await s.editor.review(c)
  if(current!==s||!s.rect||epoch!==s.editor.generation||Date.now()-s.pulse>4500)return
  if(!decision.keep){
   s.detector.rejected()
   const reasons=s.state.skips??={}
   reasons[decision.reason]=(reasons[decision.reason]||0)+1
   s.state.note='Skipped · '+decision.reason
   return
  }
  if(decision.reason==='second look')s.state.rescued=(s.state.rescued||0)+1
  s.lastPost=Date.now();s.detector.last=0
  c.duration=targetSeconds(c)
  const item={channel:s.state.channel,score:c.score,kind:c.kind,features:c.features,duration:c.duration,title:decision.title}
  if(!s.state.native){
   const first=c.adaptive||c.delay===30?chooseBuffer(s.buffers,c):s.buffers[0]
   if(!first)return
   item.duration=Math.round((Date.now()-first.time)/1000)
   first.item=item
   first.name=s.state.channel+'_'+new Date().toISOString().replace(/[:.]/g,'-')+'_'+item.title.replace(/[^a-z0-9]+/gi,'-')+'.webm'
   s.buffers=s.buffers.filter(r=>r!==first)
   first.rec.stop()
   if(!s.buffers.length)roll(s)
   s.state.note='Saving local video…'
   return
  }
  s.state.note='Creating public Twitch clip…'
  const result=await worker({cmd:'publish',key:s.key,events:s.events,reason,duration:c.duration,title:item.title})
  if(!result?.url)throw Error(result?.error||'Twitch did not confirm the clip.')
  s.state.count++;s.state.url=result.url;s.state.title=result.title
  s.state.note='Published on Twitch · '+result.title
  await remember(s,{...item,title:result.title,url:result.url})
 }catch(e){s.state.note=e.message}
 finally{s.state.pending=false}
}
function save(s,reason){
 if(!s?.rect||s.state.pending||s.queue&&reason!=='Manual'||Date.now()-s.lastPost<40000)return
 const {score,features,kind,explicit,duration}=s.state
 const delay=s.adaptive?0:s.delay
 const preRoll=reason==='Manual'?0:s.adaptive?s.state.preRoll:delay===30?20:0
 s.candidate={time:Date.now(),adaptive:s.adaptive,delay,preRoll,reason,score:score||0,features:features||{},kind:kind||'reaction',explicit,duration:s.adaptive&&reason!=='Manual'?duration||30:30}
 if(delay===30)s.candidate.events=s.events.slice()
 if(reason!=='Manual')s.state.note='Trigger · '+reason+' · '+s.candidate.kind+' · '+(s.candidate.preRoll||20)+'s of setup'
 schedule(s,reason,post)
}
function acceptAudio(s,chunk){
 if(current!==s||!s.rect||!s.editor)return
 s.pcm.copyWithin(0,chunk.length)
 s.pcm.set(chunk,s.pcm.length-chunk.length)
 s.editor.audio(chunk)
 s.lastAudio=Date.now()
}
async function captureAudio(s,input){
 s.pcm=new Float32Array(15600)
 try{
  await s.audio.audioWorklet.addModule('./stream-audio.js')
  s.capture=new AudioWorkletNode(s.audio,'stream-audio',{channelCount:1,channelCountMode:'explicit',outputChannelCount:[1]})
  s.capture.port.onmessage=e=>acceptAudio(s,e.data)
  input.connect(s.capture).connect(s.audio.destination)
  s.state.continuous=true
 }catch{
  // Fallback for older Windows WebView runtimes.
  s.meter=s.audio.createAnalyser();s.meter.fftSize=16384;input.connect(s.meter)
  s.snapshot=new Float32Array(16384)
 }
}
function tick(s){
 const now=Date.now()
 if(now-s.pulse>8000)return fail(s,'Lost contact with the Twitch player.')
 if(!s.rect)return
 if(!s.state.native&&(!s.buffers.length||now-s.buffers.at(-1).time>=(longBuffer(s)?9000:12000)))roll(s)
 const pcm=s.pcm
 const db=Math.round(10*Math.log10(1e-10+pcm.reduce((p,v)=>p+v*v,0)/pcm.length))
 const {ai,label}=model(pcm)
 const input=s.editor.observe(canvas,++s.steps)
 const result=s.detector.step({messages:s.n,unique:s.unique,db,ai,label,votes:s.votes,...input,now,blocked:!!(s.queue||s.state.pending||now-s.lastPost<40000)})
 s.editor.consider(result,now)
 s.votes={}
 if(s.steps%20===0)worker({cmd:'profile',key:s.key,profile:s.detector.profile}).catch(()=>{})
 if(s.queue||s.state.pending){
  const c=s.candidate
  if(s.queue&&(c.delay!==30||now-c.time<=10000)){
   if(result.explicit)c.explicit=true
   if(result.score>c.score){c.score=result.score;c.features=result.features}
  }
  result.duration=targetSeconds(c,Math.max(now,s.state.until||0));result.kind=c.kind
 }
 s.n=s.unique=0
 Object.assign(s.state,result,{db,voice:ai>.05?label:'—',seconds:Math.floor((now-(s.buffers[0]?.time??s.started))/1000),cooldown:Math.max(0,Math.ceil((s.lastPost+40000-now)/1000))})
 {
  const frame=s.events.at(-1)
  if(frame){
   frame.peak=Math.max(frame.peak||0,result.lines)
   if(ai>=.24&&/laugh|giggle|chuckle|snicker/i.test(label))frame.audioLaugh=1
   if(ai>=.24&&/shout|scream|yell|whoop|bellow/i.test(label))frame.audioShout=1
  }
 }
 if(result.trigger)save(s,result.reason)
}
async function start(m){
 stop()
 const s=current={started:Date.now(),steps:0,game:m.game,startedAt:m.startedAt,recent:m.recent||[],adaptive:m.adaptive,votes:{},key:m.key,events:[],lastPost:0,buffers:[],rect:m.rect,n:0,unique:0,detector:new Detector(m.mode,m.profile),state:{active:true,adaptive:m.adaptive,native:!!m.native,login:m.login,channel:m.channel,count:0,mode:m.mode,warm:15}}
 s.delay=s.state.delay=m.delay===30?30:10
 s.state.threshold=s.detector.target
 const media=m.stream
 if(s!==current){media.getTracks().forEach(t=>t.stop());throw Error('Cancelled')}
 s.media=media
 media.getTracks()[0].onended=()=>fail(s,'Sharing ended.')
 s.audio=new AudioContext({sampleRate:16000})
 const input=s.audio.createMediaStreamSource(media)
 
 await s.audio.resume()
 await captureAudio(s,input)
 video.srcObject=media;await video.play()
 model??=await loadModel()
 if(current!==s)throw Error('Cancelled')
 s.pulse=Date.now()
 s.editor=new Editor(s,worker)
 function paint(){
  if(!s.rect||video.readyState<2)return
  const [x,y,w,h]=s.rect,W=video.videoWidth,H=video.videoHeight
  const scale=Math.min(1280/(W*w),720/(H*h)),dw=W*w*scale,dh=H*h*scale
  ctx.fillStyle='black';ctx.fillRect(0,0,1280,720)
  ctx.drawImage(video,x*W,y*H,w*W,h*H,(1280-dw)/2,(720-dh)/2,dw,dh)
 }
 s.paint=paint
 setOutput(s,m.native)
 let half=false
 s.timer=setInterval(()=>{try{
  if(s.meter){s.meter.getFloatTimeDomainData(s.snapshot);acceptAudio(s,s.snapshot.subarray(8384))}
  if(Date.now()-s.lastAudio>1200)s.pcm.fill(0)
  half=!half;if(!half)tick(s)}catch(e){fail(s,e.message)}},500)
 return s.state
}
function setOutput(s,native){
 if(!native&&!s.output){
  const out=canvas.captureStream(30)
  try{
   out.addTrack(s.media.getAudioTracks()[0].clone())
   s.output=out
   if(s.rect)roll(s)
  }catch(e){out.getTracks().forEach(t=>t.stop());s.output=null;throw e}
 }else if(native&&s.output){
  for(const r of s.buffers.splice(0))if(r.rec.state!=='inactive')r.rec.stop()
  s.output.getTracks().forEach(t=>t.stop())
  s.output=null
 }
 clearInterval(s.draw)
 s.paint();s.draw=setInterval(s.paint,native?250:33)
 s.state.native=native
 s.state.seconds=0
}
export async function handle(m){
 if(m.cmd==='start')return start(m)
 if(m.cmd==='stop'){const profile=current?.detector.profile;stop();return {profile}}
 const s=current
 if(!s)return false
 if(m.cmd==='settings'){
  if(s.key!==m.key||!s.paint)return false
  if(m.native!==s.state.native){
   if(s.queue||s.state.pending)return 'busy'
   setOutput(s,m.native)
   s.state.login=m.login
  }
  s.detector.setMode(m.mode)
  s.state.mode=m.mode
  s.state.threshold=s.detector.target
  s.delay=s.state.delay=m.delay===30?30:10
  s.adaptive=s.state.adaptive=m.adaptive
  return true
 }
 if(m.cmd==='feedback'){s.detector.profile.feedback=m.feedback;return true}
 if(m.cmd==='reset'){s.detector=new Detector(s.state.mode);return true}
 if(m.cmd==='pulse'){
  s.pulse=Date.now();s.rect=m.rect;s.state.chat=m.chat;s.state.paused=!m.rect
  if(!m.rect){
   for(const r of s.buffers)r.rec.stop()
   cancelClip(s)
   s.events=[];s.votes={};s.editor.clear();s.pcm?.fill(0)
   s.buffers=[];s.state.seconds=0;s.state.warm=15
   const old=s.detector
   s.detector=new Detector(s.state.mode,old.profile)
   s.detector.candidates=old.candidates;s.detector.peak=old.peak;s.detector.last=old.last
   s.n=s.unique=0;s.state.score=0;s.state.lines=0;s.state.voice="—";s.state.db=null
  }else{
   for(const [k,n] of Object.entries(m.votes||{}))s.votes[k]=(s.votes[k]||0)+n
   s.events.push(m.votes||{});if(s.events.length>22)s.events.shift();s.n+=m.n;s.unique+=m.unique}
  return {...s.state,baselineDb:s.detector.profile.db,baselineSamples:s.detector.profile.samples}
 }
 if(m.cmd==='manual')save(s,'Manual')
 return s.state
}

