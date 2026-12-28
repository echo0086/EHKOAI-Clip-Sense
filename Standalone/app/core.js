import {handle} from './studio.js'
import {fallbackTitle} from './titles.js'
import {library,load,learn,update} from './library.js'
import {initAuth,getAuth,live,publish} from './twitch.js'
let source,pc,active=false,latest=0,testing=false,preview=false

const log=s=>{if(testing)host('test',s)}
const status=s=>{document.getElementById('status').textContent=s;log(s)}
const emit=(name,data)=>window.dispatchEvent(new CustomEvent(name,{detail:data}))
export function setPreview(v){preview=v;if(source)signal({preview})}
function signal(data){return host('signal',JSON.stringify(data),{key:source.key})}
export async function stop(message='Watching stopped'){
 const old=source
 source=null;active=false;latest=0;pc?.close();pc=null
 const saved=await handle({cmd:'stop'})
 await host('end')
 if(!testing&&saved?.profile&&old)await update(()=>learn(old.channel,saved.profile))
 status(message);emit('ended')
}
async function publicDetails(channel,login){
 if(testing)throw Error('Local tests only')
 const auth=await getAuth()
 if(!auth||!login||auth.login!==login)throw Error('Confirm your Twitch account before publishing.')
 const stream=await live(auth,channel)
 return {login:auth.login,game:stream.game_name,startedAt:stream.started_at,streamId:stream.id,broadcaster:stream.user_id}
}
export async function configure(mode,adaptive,native,login,delay=10){
 const s=source
 if(!s)throw Error('Watching stopped.')
 const fields={mode,adaptive,native,delay}
 if(native!==s.native){
  Object.assign(fields,native?await publicDetails(s.channel,login):{login:null,streamId:null,broadcaster:null})
 }
 if(source!==s)throw Error('The channel changed.')
 const request={key:s.key,cmd:'settings',login:s.login,...fields}
 while(active&&source===s){
  const done=await handle(request)
  if(done===true)break
  if(done!=='busy')throw Error('The player is reconnecting. Try again shortly.')
  await new Promise(resolve=>setTimeout(resolve,150))
 }
 if(source!==s)throw Error('Watching stopped.')
 Object.assign(s,fields)
}
export async function start(channel,mode,native,adaptive,login,delay=10){
 if(!/^[a-z0-9_]{1,25}$/.test(channel))throw Error('Enter a Twitch channel name.')
 if(source)throw Error('Stop watching first.')
 const s=source={channel,mode,native,adaptive,delay,key:crypto.randomUUID(),started:Date.now()}
 try{
  if(native)Object.assign(s,await publicDetails(channel,login))
  s.profile=await load(channel)
  s.recent=(await history()).filter(x=>x.channel===channel).slice(0,12).map(x=>x.title)
  if(source!==s)return
  status('Opening Twitch')
  await host('play',channel,{key:s.key})
  emit('started',s)
 }catch(e){if(source===s)await stop(e.message);throw e}
}
export async function history(){return (await library({cmd:'history'})).items}
export function rate(id,rating){return update(()=>library({cmd:'rate',id,rating},(name,msg)=>name===source?.channel&&handle(msg)))}
export function manual(){if(active)return handle({cmd:'manual'})}
window.desktopWorker=async m=>{
 const s=source
 if(m.cmd==='record'){if(testing&&s){log('Duration '+m.item.duration);s.named=m.item.title!==fallbackTitle;log(s.named?'Named sample':'No verified title')}if(!testing)await update(()=>library(m));emit('record');log('recorded');return}
 if(m.cmd==='download'){
  await host('file',m.file)
  for(let i=0;i<m.blob.size;i+=262144){
   const data=new Uint8Array(await m.blob.slice(i,i+262144).arrayBuffer())
   let text=''
   for(let j=0;j<data.length;j+=8192)text+=String.fromCharCode(...data.subarray(j,j+8192))
   await host('chunk',btoa(text))
  }
  await host('finish');log('download true');return {id:true}
 }
 if(!s)return
 if(m.cmd==='ended')return stop(m.error)
 if(m.key!==s.key)return
 if(m.cmd==='model'){
  const start=Date.now()
  try{
   const value=await host('model',m.data,{task:m.task})
   if(testing){
    const detail=m.task==='dialogue'?' timeline '+m.data.startsWith('{')+' setup '+!!value?.setup+' payoff '+!!value?.payoff:
     m.task==='verifyTitle'?' passed '+!!value?.first+' '+!!value?.second:
     m.task==='checkScene'?' conflicts '+!!value?.contradictsFirst+' '+!!value?.contradictsSecond:
     m.task==='review'?' '+value?.reason:
     m.task==='writerReady'?' '+!!value:''
    log('model '+m.task+detail+' ms '+(Date.now()-start))
   }
   return {value}
  }catch{log('failed '+m.task+' ms '+(Date.now()-start));return {}}
 }
 if(m.cmd==='profile'&&!testing)return update(()=>learn(s.channel,m.profile))
 if(m.cmd==='publish'&&s.native&&!testing){
  const auth=await getAuth()
  if(!auth||source!==s||Date.now()-(s.last||0)<40000)throw Error('Twitch session unavailable')
  return publish(auth,{...s,duration:m.duration,aiTitle:m.title},m.events,m.reason,title=>{
   if(source!==s||!s.native||!active||Date.now()-latest>4200)return false
   s.last=Date.now();s.recent.unshift(title);s.recent.splice(12);return true
  })
 }
}
async function receive(s,p){
 if(p.loaded){status('Waiting for playback');setPreview(preview);return}
 if(p.offer){
  if(pc){const saved=await handle({cmd:'stop'});if(saved?.profile)s.profile=saved.profile;pc.close();active=false}
  const peer=pc=new RTCPeerConnection({iceServers:[]})
  const stream=new MediaStream()
  peer.ontrack=e=>stream.addTrack(e.track)
  await peer.setRemoteDescription(p.offer)
  await peer.setLocalDescription(await peer.createAnswer())
  if(peer.iceGatheringState!=='complete')await Promise.race([new Promise(r=>peer.onicegatheringstatechange=()=>peer.iceGatheringState==='complete'&&r()),new Promise(r=>setTimeout(r,1400))])
  if(pc!==peer||source!==s)return
  await signal({answer:peer.localDescription.toJSON(),serial:p.serial})
  status('Starting analysis')
  const result=await handle({...s,cmd:'start',stream,rect:null})
  if(pc!==peer||source!==s)return
  await handle({...s,cmd:'settings'})
  if(pc!==peer||source!==s)return
  active=true;status('Watching');return
 }
 if(p.cmd==='left')return stop('The stream changed.')
 if(p.cmd!=='pulse')return
 log('pulse '+p.ready+' '+p.connected+' '+p.n+' '+!!p.rect)
 if(testing&&p.quality)log('Playback '+p.quality+' '+p.sourceWidth+'x'+p.sourceHeight+' received '+document.querySelector('video').videoWidth+'x'+document.querySelector('video').videoHeight)
 if(!active){if(p.issue)status('Cannot capture this player');else if(!p.ready&&Date.now()-s.started>18000)status('Check the Twitch player for playback prompts or an offline channel');return}
 if(pc.connectionState!=='connected')p.rect=null
 if(p.rect)latest=Date.now();else latest=0
 const state=await handle({...p,rect:p.rect?[0,0,1,1]:null})
 if(!state||s!==source)return
 log('state '+state.db+' '+state.score+' '+state.seconds+' '+state.count+' '+state.candidates+' '+!!state.until+' continuous '+!!state.continuous+' recognized '+!!state.speechActive)
 emit('snapshot',{state,s,chat:preview?p.linesChat:[]})
 if(testing&&state.trigger)log('Automatic '+state.kind+' setup '+state.preRoll+' threshold '+state.threshold)
 if(testing&&state.note?.startsWith('Skipped')&&s.lastSkip!==state.note){s.lastSkip=state.note;log('Skip '+state.note.slice(10))}
 if(testing&&state.count){log(s.named?'PASS':'No named samples');setTimeout(()=>host('exit'),500)}
}
window.desktopEvent=m=>{
 if(m.updateStatus){document.getElementById('updateStatus').textContent=m.updateStatus;return}

 const s=source
 if(!s)return
 if(m.closed===s.key)return stop('Player closed.')
 if(m.key===s.key&&m.player)receive(s,m.player).catch(e=>{if(s===source){log('error '+e.name);stop(e.message)}})
}
export async function boot(){
 testing=await host('init')
 if(testing){
  log('begin')
  initAuth(()=>{})
  await platform.runtime.sendMessage({to:'clipAuth',cmd:'status'})
  log('Account panel ready')
  window.addEventListener('error',e=>log('error '+e.lineno))
  setTimeout(()=>host('exit'),480000)
  await start('theburntpeanut','Sensitive',false,true)
 }else initAuth(message=>{if(source?.native)stop(message||'Signed out')})
}

