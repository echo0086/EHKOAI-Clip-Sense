import {SpeechStream,cueWords,condition} from './speech.js'
import {cleanSpeech} from './naming.js'
import {inspect,selectFrames} from './scene.js'
import {acceptable,fallbackTitle} from './titles.js'
export function wav(samples){
 const bytes=new Uint8Array(44+samples.length*2)
 const data=new DataView(bytes.buffer)
 const tag=(offset,str)=>bytes.set(new TextEncoder().encode(str),offset)
 tag(0,'RIFF');tag(8,'WAVEfmt ');tag(36,'data')
 for(const [i,n] of [[4,bytes.length-8],[16,16],[24,16000],[28,32000],[40,bytes.length-44]])data.setUint32(i,n,true)
 for(const [i,n] of [[20,1],[22,1],[32,2],[34,16]])data.setUint16(i,n,true)
 samples.forEach((x,i)=>data.setInt16(44+i*2,Math.max(-32768,Math.min(32767,x*32767)),true))
 let str=''
 for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192))
 return btoa(str)
}
const labels=['victory','defeat','kill_streak','death','scare','face_reaction','unusual','none']
export function exchange(words,anchor,start,end,manual){
 const split=anchor-(manual?9500:4200)
 const section=(from,to)=>cleanSpeech(words.filter(x=>x.time>from&&x.time<=to)
  .map(x=>x.phrase).join(' ')).slice(-450)
 return {earlier:section(start,split),later:section(Math.max(start,split),end)}
}
export class Editor{
 constructor(s,worker){
  this.s=s
  this.call=async(task,data='')=>{
   try{return (await worker({cmd:'model',task,data,key:s.key}))?.value}catch{return null}
  }
  this.frame=document.createElement('canvas')
  this.thumb=document.createElement('canvas')
  this.thumb.width=384;this.thumb.height=216
  this.frame.width=560;this.frame.height=316
  this.ctx=this.frame.getContext('2d',{willReadFrequently:true})
  this.recognizer=new SpeechStream((pcm,fast)=>this.call(fast?'speechFast':'speech',wav(pcm)),({phrase,ok,end,context})=>{
   this.speechOK=ok;this.status()
   if(!phrase)return
   this.words.push({time:end,phrase});this.words=this.words.slice(-24)
   // Keep negations and split cues without replaying an earlier request.
   const cue=cueWords(context,phrase)
   this.phrase=(this.phrase+' '+cue).trim().slice(-600)
   this.s.state.speechActive=true
  })
  this.generation=0
  this.clear()
  this.status('Loading local AI')
  this.check()
  this.call('writerReady').then(ready=>{this.writerReady=ready===true;this.status()})
 }
 clear(){
  this.generation++
  this.recognizer.reset()
  this.beatUntil=0;this.lastCheck=0;this.checkedPhrase=0
  this.audioHistory=[];this.historySize=0
  this.frames=[];this.words=[];this.images=[];this.phrase='';this.label='none';this.last=null
  this.s.state.visual='none';this.s.state.speechActive=false
 }
 status(label){
  const engines=[this.speechOK&&'Whisper',this.ready&&'Qwen'].filter(Boolean).join(' + ')
  this.s.state.engine=label||([engines,this.writerReady&&'Writer'].filter(Boolean).join(' · ')||'Basic · helper offline')
 }
 async check(){
  if(this.checking)return
  this.checking=true
  this.ready=(await this.call('health'))==='ready'
  this.checking=false;this.status()
 }
 audio(chunk){
  this.recognizer.push(chunk)
  this.audioHistory.push(chunk.slice());this.historySize+=chunk.length
  const delayed=this.s?.delay===30||(this.s?.queue&&this.s.candidate?.delay===30)
  const historySeconds=delayed?45:20
  while(this.historySize-this.audioHistory[0].length>=historySeconds*16000)this.historySize-=this.audioHistory.shift().length
 }
 async dialogue(duration,fallback,skipMs=0){
  // Keep the 20-second replay centered on the trigger even with a longer save delay.
  let skip=Math.round(skipMs*16)
  const count=Math.min(this.historySize-skip,320000,Math.floor(duration*16000))
  if(count<48000)return fallback
  const audio=new Float32Array(count)
  let pos=count
  for(let i=this.audioHistory.length-1;i>=0&&pos>0;i--){
   const chunk=this.audioHistory[i]
   if(skip>=chunk.length){skip-=chunk.length;continue}
   const end=chunk.length-skip,take=Math.min(pos,end)
   pos-=take;audio.set(chunk.subarray(end-take,end),pos);skip=0
  }
  const pcm=condition(audio)
  if(!pcm)return fallback
  const result=await this.call('speech',wav(pcm))
  const text=cleanSpeech(String(result||'').replace(/\[[^\]]*\]|\([^)]*\)/g,' ').replace(/\s+/g,' ').trim())
  return text.split(' ').length>=Math.max(5,fallback.split(' ').length*.35)?text:fallback
 }
 // Check an ambiguous reaction against nearby speech before starting the clip timer.
 consider(result,now){
  const s=this.s,last=this.words.at(-1)
  if(!(this.writerReady||this.ready)||!last||this.checkingBeat||s.queue||s.state.pending||result.warm||
     result.trigger||result.socialBurst||result.features.speech>=.38||s.state.cooldown||
     last.time===this.checkedPhrase||now-last.time>5000||now-this.lastCheck<6000)return
  const f=result.features
  if(Math.max(f.voice,f.visual,f.chat,f.reaction)<.4||result.score+22<result.threshold)return
  const speech=cleanSpeech(this.words.filter(w=>now-w.time<11500).map(w=>w.phrase).join(' '))
  if(speech.split(/\s+/).length<5)return
  this.checkingBeat=true;this.checkedPhrase=last.time;this.lastCheck=now
  const epoch=this.generation
  this.call('review',JSON.stringify({speech,kind:result.kind,recent:s.recent.slice(0,3)})).then(verdict=>{
   this.checkingBeat=false
   if(epoch!==this.generation||s.queue||s.state.pending||!s.rect||Date.now()-now>2500)return
   if(verdict?.keep===true&&verdict.reason==='highlight')this.beatUntil=now+3500
  })
 }
 observe(canvas,seconds){
  const {ctx}=this
  ctx.drawImage(canvas,0,0,560,316)
  // Retain a rolling minute in RAM only. A new stream or ad clears the buffer.
  const time=Date.now()
  if(this.ready){
   this.thumb.getContext('2d').drawImage(this.frame,0,0,384,216)
   const jpeg=this.thumb.toDataURL('image/jpeg',.68).split(',')[1]
   if(jpeg.length<68000)this.frames.push({time,jpeg})
  }
  this.frames=this.frames.filter(x=>time-x.time<=60000).slice(-61)
  const pixels=ctx.getImageData(0,0,560,316).data
  let diff=0,n=0
  if(this.last)for(let i=0;i<pixels.length;i+=188){
   diff+=Math.abs(this.last[i+1]-pixels[i+1]);n++
  }
  this.last=pixels
  const motion=Math.min(1,diff/(Math.max(1,n)*90))
  if(!this.ready&&(seconds%15===0||seconds<7))this.check()
  if(this.ready&&!this.busy&&!this.s.state.pending&&(seconds%(this.s.state.score>=this.s.state.threshold*.6?2:3)===0||motion>.55)){
   this.busy=true
   const generation=this.generation
   this.call('vision',this.frame.toDataURL('image/jpeg',.78).split(',')[1]).then(info=>{
    this.busy=false
    if(generation!==this.generation)return
    if(!labels.includes(info?.label)){this.ready=false;this.status();return}
    this.label=info.label
    this.s.state.visual=info.label
    this.images.push({time,label:info.label});this.images=this.images.slice(-60)
   })
  }
  const speech=this.phrase,visual=this.label
  this.phrase='';this.label='none'
  this.s.state.speechActive=Date.now()-(this.words.at(-1)?.time||0)<6500
  this.s.state.speechStatus=this.speechOK===false?'Recognition unavailable':this.s.state.speechActive?'Speech recognized':this.recognizer.busy?'Transcribing…':'Listening'
  const dialogueBeat=this.beatUntil>Date.now()
  this.beatUntil=0
  const visualTime=this.images.at(-1)?.time
  return {motion,speech,dialogueBeat,visual,visualTime,available:{speech:!!this.speechOK,visual:!!this.ready,chat:!!this.s.state.chat}}
 }
 async review(candidate){
  const s=this.s
  const anchor=candidate.time||Date.now()
  const cutoff=Math.max(Date.now()-candidate.duration*1000,anchor-32000)
  const end=Date.now()
  const focusEnd=candidate.delay===30?Math.min(end,anchor+10000):end
  const timeline=exchange(this.words,anchor,cutoff,focusEnd,candidate.reason==='Manual')
  const speech=[timeline.earlier,timeline.later].filter(Boolean).join(' ')
  const visual=this.images.filter(x=>x.time>=cutoff&&x.time<=focusEnd).map(x=>x.label).filter(x=>x!=='none')
  const recent=s.recent.filter(t=>t!==fallbackTitle).slice(0,8)
  const frames=selectFrames(this.frames,anchor,end-candidate.duration*1000,focusEnd)
  const manual=candidate.reason==='Manual'
  const explicit=candidate.explicit
  const epoch=this.generation
  s.state.note='Listening back to the conversation…'
  const recentSpeech=await this.dialogue(candidate.duration,cleanSpeech(speech),end-focusEnd)
  if(this.generation!==epoch)return {keep:false,reason:'stream changed'}
  // A missed frame or an unavailable vision server must not disable the separate writer.
  const call=(task,data)=>{
   if(this.generation!==epoch)return null
   if(!this.ready&&task==='checkScene')return null
   if(!this.ready&&!this.writerReady&&task==='review')return null
   return this.call(task,data)
  }
  const reactions=[...new Set((candidate.events||s.events).flatMap(e=>Object.keys(e).filter(k=>e[k]&&k!=='peak'&&k!=='request')))]
  // Compare to prior titles, without prompting the reviewer with canned titles or telemetry.
  const original=!manual?await call('review',JSON.stringify({...timeline,replay:recentSpeech,visual,reactions,kind:candidate.kind,recent})):null
  if(this.generation!==epoch)return {keep:false,reason:'stream changed'}
  if(frames.length>=3&&this.ready)s.state.note='Checking the title against the footage…'
  const decision=await inspect({frames,speech:recentSpeech,live:cleanSpeech(speech),timeline,recent,call,original,features:candidate.features,manual,explicit,native:s.state.native})
  if(!decision.keep)return decision
  if(!acceptable(decision.title)){
   decision.title=fallbackTitle
  }
  return decision
 }
}

