export function cancelClip(s){
 if(!s.queue)return
 clearTimeout(s.queue.timer)
 s.queue=null
 s.state.until=0
 s.state.note='Automatic clip cancelled.'
}
const windows={scare:[4,8],conversation:[8,16],gameplay:[6,12],reaction:[5,10]}
export function schedule(s,reason,post){
 if(!s.rect||s.state.pending||Date.now()-(s.lastPost||0)<40000)return
 if(reason==='Manual'){
  cancelClip(s)
  return post(s,reason)
 }
 if(s.queue)return
 const adaptive=s.adaptive
 const delay=s.delay===30?30:10
 const [min,max]=adaptive?(windows[s.state.kind]||windows.reaction):[delay,delay]
 const start=Date.now(),deadline=start+max*1000
 const q=s.queue={until:start+min*1000}
 const check=()=>{
  if(s.queue!==q)return
  const now=Date.now()
  if(!s.rect||now-s.pulse>4000||now-q.until>3000)return cancelClip(s)
  // The detector tests a two-second tail. Continue only while there is new activity.
  if(now<deadline&&adaptive&&s.state.ongoing){
   q.until=s.state.until=Math.min(deadline,now+1000)
   q.timer=setTimeout(check,q.until-now)
   return
  }
  s.queue=null;s.state.until=0
  post(s,reason)
 }
 s.state.until=q.until
 q.timer=setTimeout(check,min*1000)
}
export function targetSeconds(c,now=Date.now()){
 if(!c.preRoll)return c.duration
 return Math.min(60,Math.ceil(c.preRoll+Math.max(0,now-c.time)/1000))
}
export function chooseBuffer(buffers,c,now=Date.now()){
 if(!buffers.length)return null
 const goal=targetSeconds(c,now)
 // Prefer a little extra setup over missing the start of a play.
 const cost=r=>{
  const age=(now-r.time)/1000
  return age>=goal?age-goal:(goal-age)*3
 }
 return buffers.reduce((a,b)=>cost(a)<=cost(b)?a:b)
}


