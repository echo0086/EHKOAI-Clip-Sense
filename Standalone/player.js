(()=>{
const bus=window.chrome.webview,send=o=>bus.postMessage(o)
let preview=false,pc,media,playing,serial=0,age=0
bus.addEventListener('message',async({data})=>{
 if(typeof data.preview==='boolean')preview=data.preview
 if(data.answer&&data.serial===serial)await pc.setRemoteDescription(data.answer)
})
async function connect(video){
 playing=video
 pc?.close()
 const peer=pc=new RTCPeerConnection({iceServers:[]})
 media=video.captureStream()
 if(!media.getAudioTracks().length||!media.getVideoTracks().length)throw Error('tracks')
 media.getTracks().forEach(t=>peer.addTrack(t,media))
 await peer.setLocalDescription(await peer.createOffer())
 if(peer.iceGatheringState!=='complete')await Promise.race([new Promise(r=>peer.onicegatheringstatechange=()=>peer.iceGatheringState==='complete'&&r()),new Promise(r=>setTimeout(r,1400))])
 if(peer===pc)send({offer:peer.localDescription.toJSON(),serial:++serial})
}
let attempts=0
// Select once per player launch. Leave subsequent manual changes alone.
let quality='waiting',qualityAttempts=0,nextQuality=0
const settings='[data-a-target="player-settings-button"]'
const qualityMenu='[data-a-target="player-settings-menu-item-quality"]'
const qualityOptions='[data-a-target="player-settings-menu-item-quality-option"],[data-a-target="player-settings-menu"] input[type=radio],.video-player__container input[type=radio],.video-player__container [role=menuitemradio],[data-a-target="player-settings-menu"] [role=radio]'
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function waitFor(selector){
 for(let i=0;i<16;i++){
  const el=document.querySelector(selector)
  if(el)return el
  await delay(90)
 }
}
async function chooseQuality(){
 const button=document.querySelector(settings)
 if(!button||button.disabled)return
 if(button.getAttribute('aria-expanded')==='true'||document.querySelector(qualityMenu+','+qualityOptions)){
  quality='manual';return
 }
 quality='opening';qualityAttempts++
 let result='noMenu'
 try{
  button.click()
  const menu=await waitFor(qualityMenu)
  if(!menu)return
  result='noOptions'
  menu.click()
  await waitFor(qualityOptions)
  const options=[]
  const nodes=[...document.querySelectorAll(qualityOptions)]
  for(const el of nodes){
   const label=el.labels?.[0]||el.closest('label')||el
   const text=label.textContent||el.getAttribute('aria-label')||el.parentElement?.textContent||''
   const match=text.match(/(\d{3,4})p(\d{2,3})?/i)
   const input=el.matches('input')?el:el.querySelector('input')
   if(!match||input?.disabled||el.getAttribute('aria-disabled')==='true'||/\bauto\b/i.test(text))continue
   options.push({el:input||el,height:Number(match[1]),fps:Number(match[2]||0)})
  }
  options.sort((a,b)=>Number(b.height===1080)-Number(a.height===1080)||b.height-a.height||b.fps-a.fps)
  const best=options[0]
  if(!best)return
  if(!best.el.checked&&best.el.getAttribute('aria-checked')!=='true')best.el.click()
  result='selected'+best.height
  await delay(200)
 }catch{result='error'}
 finally{
  if(document.querySelector(qualityMenu+','+qualityOptions)||button.getAttribute('aria-expanded')==='true')button.click()
  nextQuality=Date.now()+5000
  quality=result
 }
}
async function pulse(payload){
 const video=[...document.querySelectorAll('video')].sort((a,b)=>b.clientWidth-a.clientWidth)[0]
 if(video&&video.paused&&attempts++<5)video.play().catch(()=>{})
 if(video&&!video.paused&&video.readyState>=2&&video.videoWidth){
  if(payload.rect&&qualityAttempts<3&&Date.now()>=nextQuality&&!/^(opening|manual|selected)/.test(quality))void chooseQuality()
  payload.quality=quality
  payload.sourceWidth=video.videoWidth
  payload.sourceHeight=video.videoHeight
  if(video.muted)video.muted=false
  if(!video.volume)video.volume=.7
  if(video!==playing||!media||media.getTracks().some(t=>t.readyState==='ended')||pc?.connectionState==='failed'||(++age>15&&pc?.connectionState!=='connected')){
   age=0
   try{await connect(video)}catch{playing=null;payload.issue='capture'}
  }
 }
 payload.hasVideo=!!video;payload.ready=video?.readyState||0;payload.connected=pc?.connectionState||'none'
 send(payload)
 return {showChat:preview}
}
(()=>{
 
 const path=location.pathname
 function bounds(){
  const video=[...document.querySelectorAll('video')].filter(v=>!v.paused&&v.readyState>=2).sort((a,b)=>b.clientWidth-a.clientWidth)[0]
  if(!video || [...document.querySelectorAll('[data-a-target="video-ad-label"],[data-a-target="ad-countdown"]')].some(el=>el.checkVisibility({visibilityProperty:true,opacityProperty:true})))return null
  return [0,0,1,1]
 }
 const selector='[data-a-target="chat-line-message"],.chat-line__message'
 let timer,observer
 function watch(m){
  if(m.cmd!=='watch')return
  let n=0,busy=false,votes={},showChat=false,linesChat=[]
  const lastVote=new Map(),lastMessage=new Map(),copies=new Map()
  function fingerprint(text){
   let value=0
   for(let i=0;i<text.length;i++)value=(Math.imul(value,31)+text.charCodeAt(i))|0
   return value
  }
  const cues={
   '1v1':/\b1\s*v(?:s)?\s*1\b/i,'1v2':/\b1\s*v(?:s)?\s*2\b/i,'1v3':/\b1\s*v(?:s)?\s*3\b/i,
   '1v4':/\b1\s*v(?:s)?\s*4\b/i,'1v5':/\b1\s*v(?:s)?\s*5\b/i,
   request:/\b(clip (this|it|that)|someone clip|somebody clip|make a clip|save that clip)\b/i,
   giveaway:/\b(give ?away|raffle|enter to win|free skins?)\b/i,
   rip:/^(?:f+|rip|o7|press f)(?:\s|[.!]|$)/i,bro:/\bbr[o0]{2,}\b/i,
   overtime:/\bovertime\b/i,raid:/\b(welcome raiders|thanks for the raid|raid hype)\b/i,
   gift:/\b(gifted subs?|gift subs?|sub bomb)\b/i,bug:/\b(glitch(?:ed)?|bugged)\b/i,
   cat:/\b(cat cam|cat cameo|cute cat|kitty cam)\b/i,dog:/\b(dog cam|dog cameo|cute dog|puppy cam)\b/i,
   food:/\btaste test\b/i,joke:/\b(good joke|that punchline|funny joke)\b/i,story:/\b(story ?time|that story)\b/i,
   clutch:/\bclutch(?:ed)?\b/i,ace:/\bace(?:d)?\b/i,scare:/\b(jump ?scare|scared me|jumpscared)\b/i,
   win:/\b(victory|we won|winner|big win|gg ez)\b/i,fail:/\b(fail|choked|threw|fumble|whiff)\b/i,
   aim:/\b(headshot|one tap)\b/i,boss:/\bboss (fight|battle)\b/i,record:/\b(world record|new pb)\b/i,
   comeback:/\bcomeback\b/i,save:/\bwhat a save\b/i,funny:/\b(lmao+|lol+|kekw|kekl|lul+|omegalul|lmfao+|(?:ha){2,}|rofl|laughing)\b/i,shock:/\b(no way|omg|insane|unreal|pog(?:gers|champ|u)?|holy|crazy|letsgo|monkas|widepeepohappy)\b/i
  }
  const seen=new WeakSet(document.querySelectorAll(selector)),users=new Set()
  function count(el){
   if(seen.has(el))return
   seen.add(el)
   const user=el.querySelector('[data-a-user]')?.getAttribute('data-a-user')||el.querySelector('.chat-author__display-name')?.textContent
   const id=user?.trim().toLowerCase()
   if(!id||users.has(id)||/^(nightbot|streamelements|streamlabs|moobot|fossabot|sery_bot|wizebot|botrix|soundalerts|streamstickers|commanderroot)$/.test(id)||el.querySelector('[data-a-badge="bot"]'))return
   const original=Array.from(el.querySelectorAll('.text-fragment,[data-a-target="chat-message-text"],img.chat-image,img.chat-line__message--emote'),x=>x.alt||x.textContent).join(' ').slice(0,500)
   const msg=original.normalize('NFKC').toLowerCase().replace(/[’']/g,'').replace(/\s+/g,' ').trim()
   if(!msg||/^[!\/]|https?:\/\/|www\.|buy followers|free viewers|discord\.gg/.test(msg))return
   // Spam filters stay in this tab. Chat preview is opt-in and excluded from detection and storage.
   const now=Date.now()
   const keyHash=fingerprint(msg),repeat=lastMessage.get(id)
   if(repeat&&(now-repeat.time<1400||(keyHash===repeat.keyHash&&now-repeat.time<10000)))return
   lastMessage.set(id,{keyHash,time:now})
   const negated=/\b(dont|do not|not|never|stop|no)(?: \w+){0,3} clip(?:ping)?\b/i.test(msg)
   const negative=/\b(no|not|almost|nearly|didnt|missed|fake|wasnt) (?:a |an |the )?(clutch|ace|headshot|win|record|victory|save)\b/.test(msg)
   const hits=Object.entries(cues).filter(([key,re])=>re.test(msg)&&!(key==='request'&&negated)&&!negative).map(([key])=>key)
   if(/[🤣😂💀]/u.test(msg)&&!hits.includes('funny'))hits.push('funny')
   if(/[😲😱🤯]/u.test(msg)&&!hits.includes('shock'))hits.push('shock')
   const social=hits.some(k=>['raid','gift','giveaway'].includes(k))
   // Preserve independent reactions and explicit clip requests; cap copy/paste traffic.
   if(msg.length>=22||!hits.length){
    const old=copies.get(keyHash)
    const copy=old&&old.time>now-9000?old:{time:now,count:0}
    copies.set(keyHash,copy)
    if(++copy.count>2&&!social)return
   }
   for(const key of hits){
    if(social&&!['raid','gift','giveaway'].includes(key))continue
    const tag=id+'|'+key
    if((lastVote.get(tag)||0)>now-22000)continue
    lastVote.set(tag,now)
    votes[key]=(votes[key]||0)+1
   }
   if(social)return
   if(showChat&&linesChat.length<12)linesChat.push({author:user.trim().slice(0,30),body:original.slice(0,230)})
   users.add(id)
   n++
  }
  observer=new MutationObserver(records=>{
   for(const r of records)for(const el of r.addedNodes)if(el.nodeType===1){
    if(el.matches(selector))count(el)
    else el.querySelectorAll(selector).forEach(count)
   }
  })
  observer.observe(document.body,{childList:true,subtree:true})
  async function tick(){
   if(busy)return
   busy=true
   for(const [id,time] of lastVote)if(time<Date.now()-22000)lastVote.delete(id)
   for(const [id,x] of lastMessage)if(x.time<Date.now()-10000)lastMessage.delete(id)
   for(const [hash,x] of copies)if(x.time<Date.now()-9000)copies.delete(hash)
   const payload={to:'worker',cmd:location.pathname===path?'pulse':'left',key:m.key,votes,rect:bounds(),n,unique:users.size,chat:!!document.querySelector('.chat-scrollable-area__message-container,[data-test-selector="chat-scrollable-area__message-container"],'+selector)}
   if(showChat&&payload.rect&&payload.cmd==='pulse')payload.linesChat=linesChat
   linesChat=[];votes={};n=0;users.clear()
   try{const reply=await pulse(payload);showChat=reply?.showChat===true;if(!reply||payload.cmd==='left')cleanup()}catch{cleanup()}
   busy=false
  }
  timer=setInterval(tick,1000);tick()
 }
 function cleanup(){clearInterval(timer);observer?.disconnect()}
 
 watch({cmd:'watch'})
 return bounds()
})()


send({loaded:true})
})()
