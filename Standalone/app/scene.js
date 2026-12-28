import {cleanSpeech,spokenTitle,nameMoment,titleSupport} from './naming.js'
import {corroborated} from './detect.js'
export function selectFrames(buffer,anchor,start,end){
 const valid=buffer.filter(x=>x.time>=start&&x.time<=end)
 if(valid.length<3)return []
 const targets=[start,anchor-4500,anchor-1500,anchor+500,anchor+3000,end]
 const selected=new Set()
 for(const t of targets){
  const nearest=valid.filter(x=>!selected.has(x)).sort((a,b)=>Math.abs(a.time-t)-Math.abs(b.time-t))[0]
  if(nearest)selected.add(nearest)
 }
 return [...selected].sort((a,b)=>a.time-b.time).map(x=>x.jpeg)
}
export function decide({original,check,title,explicit,manual,features={},native}){
 const why=original?.reason
 const forced=manual||explicit
 if(!forced&&why==='duplicate')return {keep:false,reason:'duplicate'}
 if(!forced&&(why==='spam'||check?.ad===true))return {keep:false,reason:'spam or promotion'}
 const accepted=original?.keep===true
 const rescue=!accepted&&(!why||why==='unclear'||why==='routine')&&check?.payoff===true&&title&&corroborated({chat:0,reaction:0,...features})
 if(!forced&&!accepted&&!rescue&&(original||native))return {keep:false,reason:why==='routine'?'routine play':why==='unclear'?'no clear payoff':'review unavailable'}
 return {keep:true,title,reason:rescue?'second look':'accepted'}
}
export async function inspect({frames,speech,live='',timeline,recent,call,original,features,manual,explicit,native}){
 const forced=manual||explicit
 if(!forced&&['duplicate','spam'].includes(original?.reason))return decide({original,native})
 const replay=cleanSpeech(speech)
 const earlier=cleanSpeech(timeline?.earlier||'').slice(-450)
 const later=cleanSpeech(timeline?.later||'').slice(-450)
 const context=earlier&&later?{earlier,later,replay}:null
 const clean=earlier&&later?[earlier,later,replay].join(' '):replay
 const hook=await nameMoment({speech:replay,visual:[],votes:{},recent,call:null})
 const choices=new Map()
 if(hook)choices.set(hook,1)
 const add=option=>{
  const candidate=spokenTitle(option,clean,recent)
  if(!candidate)return
  const score=titleSupport(candidate,replay,live,earlier,later)
  if(Number.isFinite(score))choices.set(candidate,score)
 }
 const enough=clean.split(/\s+/).length>=4
 if(call&&enough&&!hook){
  const draft=await call('dialogue',context?JSON.stringify(context):replay)
  // Verify titles against speech, never the model's own summary.
  for(const option of [draft?.first,draft?.second])add(option)
  if(choices.size<2){
   const revision=await call('title',JSON.stringify({nearReaction:replay}))
   for(const option of [revision?.caption,revision?.shorter])add(option)
  }
  // One focused retry when the full exchange produced no usable headline.
  // Keep both grounding and verification tied to the original evidence.
  if(!choices.size&&replay.split(/\s+/).length>24){
   const focus=replay.split(/\s+/).slice(-22).join(' ')
   const retry=await call('dialogue',focus)
   for(const option of [retry?.second,retry?.first])add(option)
  }
 }
 const [first='',second='']=[...choices.keys()].sort((a,b)=>choices.get(b)-choices.get(a))
 let check,title=''
 const extra=context&&(!replay.includes(earlier)||!replay.includes(later))
 const evidence=JSON.stringify({dialogue:replay,...(extra?{earlier,later}:{}),first,second})
 const verify=call&&first&&!hook?call('verifyTitle',evidence):null
 // The visual pass may veto a title but cannot introduce its own subjects or captions.
 if(call&&frames.length>=3)check=await call('checkScene',JSON.stringify({frames,context:evidence}))
 const verified=await verify
 if(first&&(hook||verified?.first===true)&&check?.contradictsFirst!==true)title=first
 else if(second&&verified?.second===true&&check?.contradictsSecond!==true)title=second
 return decide({original,check,title,explicit,manual,features,native})
}
