import {speechCue} from './detect.js'
// Live recognition uses overlapping windows. Samples and words stay in RAM.
export function cueWords(context,phrase){
 const cue=speechCue(context)
 const prefix=context.slice(0,Math.max(0,context.length-phrase.length))
 if(cue==='request'&&speechCue(prefix)==='request')return ''
 if(speechCue(phrase)==='request'&&cue!=='request')return context
 if(cue&&speechCue(prefix)!==cue)return context
 return phrase
}
const rate=16000,step=3*rate
const tokens=s=>s.toLowerCase().replace(/[’']/g,'').match(/[a-z0-9]+/g)||[]
export function freshWords(before,phrase){
 const a=tokens(before),parts=phrase.trim().split(/\s+/),b=tokens(phrase)
 if(!b.length)return ''
 for(let n=Math.min(a.length,b.length);n>=1;n--){
  if(a.slice(-n).every((w,i)=>w===b[i])){
   if(n===b.length)return ''
   if(n===1&&b[0].length<=2)break
   let index=0,count=0
   while(index<parts.length&&count<n)count+=tokens(parts[index++]).length
   return parts.slice(index).join(' ')
  }
 }
 return phrase
}
export function condition(samples){
 // Remove low rumble and use bounded gain on the transcription copy only.
 const out=new Float32Array(samples.length)
 let low=0,energy=0,peak=0
 for(let i=0;i<samples.length;i++){
  low+=.031*(samples[i]-low)
  const x=out[i]=samples[i]-low
  peak=Math.max(peak,Math.abs(x));energy+=x*x
 }
 const rms=Math.sqrt(energy/samples.length)
 if(!Number.isFinite(rms)||rms<.00025||peak<.001)return null
 const gain=Math.min(12,.96/peak,Math.max(1,.09/rms))
 for(let i=0;i<out.length;i++)out[i]*=gain
 return out
}
export class SpeechStream{
 constructor(recognize,receive){this.recognize=recognize;this.receive=receive;this.reset()}
 reset(){
  this.epoch=(this.epoch||0)+1;this.queue=[];this.previous='';this.lastEnd=0
  this.buffer=new Float32Array(2*step);this.size=0;this.since=0
 }
 push(chunk,time=Date.now()){
  for(let i=0;i<chunk.length;){
   const size=Math.min(chunk.length-i,step-this.since)
   this.buffer.set(chunk.subarray(i,i+size),this.size)
   this.since+=size;this.size+=size;i+=size
   if(this.since===step){
    const end=time-(chunk.length-i)/rate*1000
    const pcm=condition(this.buffer.subarray(0,this.size))
    if(pcm){
     this.queue.push({pcm,end,epoch:this.epoch})
     // Bound latency under sustained CPU overload. Each queued job spans two hops.
     if(this.queue.length>3)this.queue.splice(1,1)
     this.drain()
    }
    this.buffer.copyWithin(0,this.size-step,this.size)
    this.size=step;this.since=0
   }
  }
 }
 async drain(){
  if(this.busy)return
  this.busy=true
  try{
   while(this.queue.length){
    const {pcm,end,epoch}=this.queue.shift()
    let result
    try{result=await this.recognize(pcm,this.queue.length>0)}catch{}
    if(epoch!==this.epoch)continue
    const ok=typeof result==='string'
    const text=ok?result.replace(/\[[^\]]*\]|\([^)]*\)/g,' ').replace(/\s+/g,' ').trim().slice(0,440):''
    let phrase=freshWords(end-this.lastEnd<4500?this.previous:'',text)
    if(/^(thank you( for watching)?|subscribe|you|thanks for watching|bye)[.! ]*$/i.test(phrase))phrase=''
    this.previous=text;this.lastEnd=end
    this.receive({phrase,end,ok,context:text})
   }
  }finally{this.busy=false}
 }
}

