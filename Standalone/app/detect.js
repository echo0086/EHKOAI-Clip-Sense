export const weights=Object.freeze({speech:25,reaction:18,voice:22,visual:20,chat:10,volume:5})
const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x))
const num=x=>Number.isFinite(x)?x:0
const sum=(rows,key)=>rows.reduce((a,x)=>a+num(x[key]),0)
const peak=(rows,key)=>Math.max(0,...rows.map(x=>num(x[key])))
const limits={Sensitive:55,Balanced:75,Strict:87}
// Learn from delayed scores. Each channel retains ten minutes of usable history.
const policies={Sensitive:[.89,4,24,60],Balanced:[.94,7,36,74],Strict:[.98,11,49,88]}
export function thresholdFor(mode,scores=[]){
 const base=limits[mode]??75
 if(scores.length<30)return base
 const [q,margin,min,max]=policies[mode]||policies.Balanced
 const sorted=scores.slice().sort((a,b)=>a-b)
 const target=clamp(sorted[Math.ceil(sorted.length*q)-1]+margin,min,max)
 const confidence=clamp((scores.length-30)/30)
 return Math.round(base+(target-base)*confidence)
}
export function evidence(f){
 // Count the microphone mix and chat only once each. Volume alone is never evidence.
 return ['speech','voice','visual','chat'].filter((_,i)=>[f.speech>=.38,f.voice>=.32,f.visual>=.4,Math.max(f.reaction||0,f.chat||0)>=.35][i])
}
export const corroborated=f=>evidence(f).length>=2
const modes={
 Sensitive:{align:5,bonus:7,delay:0,reset:8},
 Balanced:{align:4,bonus:5,delay:1,reset:11},
 Strict:{align:3,bonus:3,delay:1,reset:15}
}
const gameplay=['clutch','ace','win','aim','boss','record','comeback','save','overtime','1v1','1v2','1v3','1v4','1v5']
const social=['raid','gift','giveaway']
const semantic=[...gameplay,'scare','funny','shock','fail','bug','cat','dog','story','food','joke','request','rip','bro']
const visualScore={victory:1,defeat:.82,kill_streak:1,death:.8,scare:1,face_reaction:.88,unusual:.72}
const phrases={
 clutch:/\b(clutch(?:ed)?|how (?:did|do) (?:i|we|you) (?:do|survive|win|hit|pull)|(?:one|1) (?:versus|v) (?:two|three|four|five|[2-5]))\b/,
 win:/\b(we won|i won|we did it|i did it|let'?s go+|world record|personal best|first place|finally beat)\b/,
 scare:/\b(jump ?scare|scared (?:me|the)|terrified me|i just screamed|heart attack)\b/,
 shock:/\b(no way|can'?t believe|cannot believe|what just happened|how is that possible|you have got to be kidding|did that just happen|there is no way|i was not expecting|where did that come from|how did that work|did (?:you|anyone) (?:guys )?see that|that (?:was|is) (?:insane|crazy|unbelievable|impossible))\b/,
 funny:/\b(funniest|hilarious|can'?t stop laughing|that got me|that cracked me up|i can'?t breathe from laughing|that was (?:so )?funny|i'?m crying|i'?m dying laughing)\b/,
 fail:/\b(we threw|i choked|i missed|i just died|i messed up|how did i die|what a fail|i just threw|i just lost|that was my teammate|wrong button|i just shot my|how did that miss)\b/,
 mild:/\b(oh my god|what the|are you kidding|wait wait|wow|holy|damn|unreal|bro)\b/
}
export function speechCue(text){
 const s=String(text||'').toLowerCase().replace(/’/g,"'").replace(/[^\w' ]+/g,' ').replace(/\s+/g,' ').trim()
 const negative=/\b(?:no|never|not|don'?t|do not|stop|avoid|please don'?t)(?: \w+){0,3} clip(?:ping)?\b/.test(s)
 if(!negative&&/\b(?:clip (it|this|that)|(?:get|make|save) (?:a|that) clip|someone clip|somebody clip)\b/.test(s))return 'request'
 return Object.keys(phrases).find(k=>phrases[k].test(s))||''
}

// Feedback affects this channel's weights only. Never store recognized words or chat identities.
export function applyFeedback(profile={},features={},rating=0){
 const f=profile.feedback??={}
 const change=clamp(num(rating),-2,2)
 for(const k of Object.keys(weights))f[k]=clamp(num(f[k])+change*clamp(num(features[k])),-8,8)
 return profile
}

export class Detector{
 constructor(mode='Balanced',profile={}){
  this.mode=mode
  this.profile=profile||{}
  this.profile.cues??={}
  this.profile.scores??=[]
  this.peak=0
  this.candidates=0
  this.history=[]
  this.samples=0
  this.last=100
  this.policy=modes[mode]||modes.Balanced
  this.armed=true;this.streak=0;this.quiet=0
  this.target=thresholdFor(mode,this.profile.scores)
 }
 setMode(mode){
  if(!Object.hasOwn(modes,mode))throw Error('Unknown detection mode')
  if(this.mode===mode)return
  this.mode=mode
  this.policy=modes[mode]
  this.target=thresholdFor(mode,this.profile.scores)
  this.streak=0
 }
 rejected(){
  // Only a new burst can re-arm after a rejected review.
  this.last=Math.max(this.last,40-this.policy.reset)
  this.streak=0
 }
 // Learn delayed observations, so a spike does not raise its own baseline.
 learn(row){
  const p=this.profile
  if(Number.isFinite(row.calibration)){
   p.scores.push(row.calibration)
   if(p.scores.length>600)p.scores.shift()
  }
  const smooth=(key,value,a)=>{p[key]=Number.isFinite(p[key])?p[key]+(value-p[key])*a:value}
  // A long celebration should not become the new normal before the next play.
  const a=Math.max(1/180,1/(1+num(p.samples)))*(row.highlight ? .08 : 1)
  if(row.chatLive){
   const rate=num(p.rate),bounded=Math.min(row.messages,Math.max(5,4*rate+3))
   smooth('rateDeviation',Math.abs(bounded-rate),a)
   smooth('rate',bounded,a)
   smooth('reaction',Math.min(row.reaction,Math.max(3,4*num(p.reaction)+2)),a)
  }
  if(row.db>-65&&Number.isFinite(p.db))smooth('noise',Math.min(15,Math.abs(row.db-p.db)),a)
  if(row.db>-65)smooth('db',Number.isFinite(p.db)?clamp(row.db,p.db-10,p.db+10):row.db,a)
  smooth('voice',row.voice,a)
  smooth('motion',row.motion,a)
  smooth('visual',row.visualScore,a)

  for(const key of new Set([...Object.keys(p.cues),...Object.keys(row.cues)])){
   const v=num(p.cues[key])
   p.cues[key]=v+((row.cues[key]?1:0)-v)*a
  }
  p.samples=Math.min(3600,num(p.samples)+1)
 }
 step({messages=0,unique=0,db=-100,ai=0,label='',votes={},speech='',dialogueBeat=false,visual='none',motion=0,available={},blocked=false,now=Date.now(),visualTime=now}={}){
  const p=this.profile,h=this.history
  this.samples++
  const cue=speechCue(speech)||(dialogueBeat?'dialogue':'')
  const cues={}
  let reaction=0
  for(const key of semantic){
   const n=clamp(num(votes[key]),0,5000)
   if(!n)continue
   cues[key]=true
   reaction=Math.max(reaction,n*(key==='bro'?.35:key==='rip'?.65:1)/(1+2*num(p.cues[key])))
  }
  if(cue)cues[cue]=true
  const voice=clamp(num(ai)*2.6)
  const speak=cue==='request'?1:cue==='mild'?.5:cue==='dialogue'?.88:cue?1:0
  const visualStrength=Object.hasOwn(visualScore,visual)?visualScore[visual]:0
  const row={now,visualTime,chatLive:available.chat!==false,
   messages:clamp(Math.min(num(messages),num(unique)),0,5000),db:clamp(num(db),-100,0),
   voice,label,visual,visualScore:visualStrength,motion:clamp(num(motion)),reaction,cues,
   social:sum([votes],'gift')+sum([votes],'raid')+sum([votes],'giveaway'),
   requests:num(votes.request),speechRequest:cue==='request'?1:0,
   speech:speak/(1+Math.min(1.5,4*num(p.cues[cue])))
  }
  h.push(row)
  if(h.length>8)this.learn(h.shift())
  const policy=this.policy
  const window=h.slice(-policy.align).filter(r=>now-r.now<policy.align*1000+250)
  const current=h.slice(-5),lines=sum(current,'messages'),expected=5*num(p.rate)
  const chatBase=window.length*num(p.rate)
  const chatLines=sum(window,'messages')
  const excess=chatLines-chatBase
  const chat=chatLines>=4?clamp(excess/Math.max(6,chatBase*1.15,3*Math.sqrt(chatBase),5*num(p.rateDeviation))):0
  const gain=peakDb(window)-(p.db??db)
  const volume=Number.isFinite(p.db)?clamp((gain-Math.max(3,num(p.noise)))/10):0
  const bestVoice=window.reduce((a,b)=>a.voice>b.voice?a:b)
  // Vision results can arrive several ticks after the frame was captured.
  const visible=window.filter(x=>now-x.visualTime<policy.align*1000+250)
  const bestVision=visible.reduce((a,b)=>a.visualScore>b.visualScore?a:b,{visualScore:0,visual:'none'})
  const motionDelta=clamp((peak(window,'motion')-num(p.motion)-.12)*2)
  const explicit=!!row.speechRequest||(row.requests>0&&sum(h,'requests')>=2)
  const socialBurst=sum(window,'social')>=Math.max(2,sum(window,'reaction'))
  const features={
   speech:peak(window,'speech'),
   reaction:socialBurst?0:clamp((sum(window,'reaction')-window.length*num(p.reaction))/Math.max(3,chatBase*.16)),
   voice:clamp(bestVoice.voice-num(p.voice)*.95),
   visual:clamp(bestVision.visualScore-num(p.visual)*.8+motionDelta*.14),
   chat:socialBurst?0:chat,volume
  }
  let points=0,total=0
  for(const [k,w] of Object.entries(weights)){
   if(available[k==='reaction'?'chat':k]===false){features[k]=0;continue}
   total+=w
   points+=w*features[k]*(1+clamp(num(p.feedback?.[k])*.04,-.28,.28))
  }
  const signals=evidence(features)
  // Reward agreement across independent channels. Volume and chat speed cannot double vote.
  const score=Math.round(100*clamp(points/Math.max(total,1)+(signals.length>=3?policy.bonus/100:0)))
  const warm=Math.max(0,(p.scores.length>=60?8:15)-this.samples)
  const next=thresholdFor(this.mode,p.scores)
  this.target+=clamp(next-this.target,-2,1)
  const threshold=this.target
  if(!warm)this.peak=Math.max(this.peak,score)
  const fresh=!!cue||row.visualScore>=.6&&visible.includes(row)||row.voice>=Math.max(.32,num(p.voice)+.22)||
    row.reaction>=1||row.messages>=Math.max(3,num(p.rate)*1.6)
  this.quiet=score<threshold*.72||!fresh?this.quiet+1:0
  if(this.quiet>=3)this.armed=true
  const supported=signals.length>=2
  const ready=!warm&&!socialBurst&&supported&&score>=threshold
  const surge=signals.length>=3||score>=threshold+12||features.speech>=.85&&features.voice>=.55
  this.streak=ready&&(fresh||this.streak)?this.streak+1:0
  const eligible=ready&&this.armed&&(fresh||this.streak===2)&&this.streak>(surge?0:policy.delay)
  const trigger=!blocked&&this.last+1>=40&&(explicit||eligible)
  row.highlight=trigger||blocked||(!this.armed&&supported&&this.last<60)
  if(!warm&&!socialBurst&&!explicit&&db>-65&&!row.highlight)row.calibration=score
  if(trigger){this.candidates++;this.armed=false;this.streak=0}
  this.last=trigger?0:this.last+1
  const has=k=>window.some(x=>x.cues[k])
  const kind=has('scare')||bestVision.visual==='scare'?'scare':
   gameplay.some(has)||['victory','defeat','death','kill_streak'].includes(bestVision.visual)?'gameplay':
   has('dialogue')||has('funny')||has('story')||has('joke')||/laugh|giggle|snicker|chuckle/i.test(bestVoice.label)&&bestVoice.voice>.3?'conversation':'reaction'
  const recent=window.slice(-2)
  const ongoing=peak(recent,'speech')>.45||peak(recent,'voice')>Math.max(.45,num(p.voice)+.25)||
   sum(recent,'reaction')>=Math.max(2,4*num(p.reaction))||peakDb(recent)>(p.db??db)+Math.max(8,2*num(p.noise))||
   sum(recent,'messages')>=Math.max(4,num(p.rate)*4+2)||peak(recent,'motion')>num(p.motion)+.35
  const first=window.find(x=>x.speech>.35||x.voice>.32||x.reaction>=1)
  const onset=Math.min(first?.now??now,...visible.filter(x=>x.visualScore>.4).map(x=>x.visualTime))
  const lead=Math.min(7,Math.max(0,(now-onset)/1000)+(features.speech>.35?3:0))
  const preRoll=Math.round(({scare:10,gameplay:17,conversation:25,reaction:13}[kind])+lead)
  const duration=preRoll+({scare:6,gameplay:10,conversation:13,reaction:8}[kind])
  const reason=explicit?'Clip request':signals.map(k=>({speech:has('dialogue')?'Dialogue':'Speech',voice:'Voice',visual:'Action',chat:'Chat'})[k]).join(' + ')||'Baseline'
  return {score,threshold,socialBurst,learned:p.scores.length,peakScore:this.peak,candidates:this.candidates,trigger,reason,lines,expected,gain,warm,features,duration,preRoll,ongoing,explicit,kind}
 }
}
function peakDb(rows){return Math.max(...rows.map(x=>x.db))}


