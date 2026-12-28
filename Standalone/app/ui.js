import {boot,start,stop,manual,setPreview,history,rate,configure} from './core.js'
import {connect} from './twitch.js'
import {twitchClientId} from './registration.js'
const $=id=>document.getElementById(id),keys=['speech','reaction','voice','visual','chat','volume']
let running=false,account={},muted=true,controller,prev='',points=[]
let watching=null,changing=false
const valid=x=>typeof x==='string'&&/^[a-z0-9_]{1,25}$/.test(x)
function recentList(){
 let items=[]
 try{items=JSON.parse(localStorage.recentChannels||'null')}catch{items=null}
 if(!Array.isArray(items)){
  items=[localStorage.last]
  try{items.push(...JSON.parse(localStorage.items||'[]').map(x=>x.channel))}catch{}
  items.push(...Object.keys(localStorage).filter(k=>k.startsWith('learning:')).map(k=>k.slice(9)))
 }
 return [...new Set(items.filter(valid))].slice(0,12)
}
function hideRecents(){
 $('recents').hidden=true
 $('recentButton').setAttribute('aria-expanded','false')
}
function showRecents(filter=''){
 if(running)return
 const box=$('recents'),channels=recentList()
 box.replaceChildren(el('small',channels.length?'Recent channels':'No recent channels yet'))
 for(const name of channels.filter(x=>x.includes(filter))){
  const b=el('button',name)
  b.onclick=()=>{$('channel').value=name;hideRecents();refresh();$('channel').focus()}
  box.append(b)
 }
 if(filter&&!box.querySelector('button'))return hideRecents()
 if(channels.length){
  const clear=el('button','Clear recent channels')
  clear.className='clear'
  clear.onclick=()=>{localStorage.recentChannels='[]';localStorage.removeItem('last');hideRecents();$('channel').focus()}
  box.append(clear)
 }
 box.hidden=false
 $('recentButton').setAttribute('aria-expanded','true')
}
$('recentButton').onclick=()=>$('recents').hidden?showRecents():hideRecents()
$('channel').oninput=()=>showRecents(login())
const channelBox=$('channel').parentElement
document.addEventListener('pointerdown',e=>{if(!channelBox.contains(e.target))hideRecents()})
channelBox.onfocusout=e=>{if(!channelBox.contains(e.relatedTarget))hideRecents()}
channelBox.onkeydown=e=>{
 if(e.key==='Escape'){hideRecents();$('channel').focus();return}
 if(e.key==='Enter'&&e.target===$('channel')){hideRecents();$('start').click();return}
 if(!['ArrowDown','ArrowUp'].includes(e.key))return
 e.preventDefault()
 if($('recents').hidden)showRecents()
 const nodes=[...$('recents').querySelectorAll('button')],idx=nodes.indexOf(e.target)
 nodes[e.key==='ArrowDown'?(idx+1)%nodes.length:(idx<=0?nodes.length-1:idx-1)]?.focus()
}
const summary=elSummary()
function elSummary(){
 const node=document.createElement('span')
 $('events').previousElementSibling.append(document.createElement('i'),node)
 return node
}
const fmt=v=>String(v??'—').replaceAll('_',' ')
const el=(type,text)=>{const e=document.createElement(type);e.textContent=text;return e}
const time=t=>new Date(t).toLocaleTimeString()
const login=()=>$('channel').value.trim().toLowerCase().replace(/^https?:\/\/(www\.)?twitch\.tv\//,'').replace(/\/$/,'')
function row(id,title,text){
 const node=el('article','')
 node.append(el('small',title),document.createTextNode(text))
 $(id).prepend(node)
 while($(id).children.length>80)$(id).lastElementChild.remove()
 return node
}
function note(text){if(text&&text!==prev){prev=text;row('events',time(Date.now()),text)}}
function fields(id,names,values,subs=[]){
 $(id).replaceChildren(...names.map((name,i)=>{
  const box=el('div','')
  box.append(el('small',name),el('b',fmt(values[i])))
  if(subs[i])box.append(el('small',subs[i]))
  return box
 }))
}
for(const [i,name] of ['Speech cues','Chat reactions','Vocal excitement','Visual events','Chat speed','Loudness'].entries()){
 const bar=el('div',''),fill=el('div',''),pct=el('span','')
 bar.className='bar';fill.id='signal-'+keys[i];pct.id='pct'+i;bar.append(fill)
 $('signals').append(el('div',name),bar,pct)
}
function draw(){
 const canvas=$('plot'),w=canvas.clientWidth,h=canvas.clientHeight,r=devicePixelRatio
 canvas.width=w*r;canvas.height=h*r
 const ctx=canvas.getContext('2d')
 ctx.scale(r,r);ctx.font='12px Segoe UI';ctx.fillStyle='#aeb1c0'
 const y=v=>h-9-v/100*(h-18)
 for(let v=0;v<=100;v+=25){
  ctx.fillText(v,0,y(v)+4);ctx.fillStyle='#34363f';ctx.fillRect(30,y(v),w-35,1);ctx.fillStyle='#aeb1c0'
 }
 if(!points.length)return
 const x=t=>w-6-(points.at(-1).t-t)/90000*(w-36)
 for(const key of ['score','threshold']){
  ctx.beginPath()
  for(const p of points)ctx.lineTo(x(p.t),y(p[key]))
  ctx.strokeStyle=key==='score'?'#ff9276':'#8fe7c5';ctx.lineWidth=key==='score'?2.5:1.5
  ctx.setLineDash(key==='score'?[]:[6,4]);ctx.stroke()
  if(key==='score'){
   const grad=ctx.createLinearGradient(0,0,0,h);grad.addColorStop(0,'#ff92768a');grad.addColorStop(1,'#ff927608')
   ctx.lineTo(w-6,h-9);ctx.lineTo(x(points[0].t),h-9);ctx.fillStyle=grad;ctx.fill()
   ctx.beginPath();ctx.arc(w-6,y(points.at(-1).score),4,0,7);ctx.fillStyle='#ff9276';ctx.fill()
  }
 }
}
function render(v={}){
 fields('stats',['Score','Threshold','Peak','Triggers','Clips'],[v.score,v.threshold,v.peakScore,v.candidates,v.count])
 const remaining=Math.ceil((v.until-Date.now())/1000)
 fields('metrics',['Chat / 5 sec','Audio level','Voice','Visual cue','Clip timing'],
 [v.active?v.chat?(v.lines||0)+' messages':'Hidden':null,v.db!=null?v.db+' dB':null,v.voice,v.visual,v.active?v.adaptive?(v.duration||30)+'s adaptive':(v.delay||10)+'s delay':null],
 v.active?['Typical '+(v.expected||0).toFixed(1),'Baseline '+(v.baselineDb||0).toFixed(1)+' dB',v.speechStatus||'Listening',fmt(v.kind),v.pending?'Reviewing':remaining>0?'Clip in '+remaining+'s':v.cooldown?'Cooldown '+v.cooldown+'s':v.native?'Public Twitch':(v.seconds||0)+'s buffered']:[])
 keys.forEach((key,i)=>{
  const n=Math.round((v.features?.[key]||0)*100)
  $('signal-'+key).style.width=n+'%';$('pct'+i).textContent=v.active?n+'%':'—'
 })
 $('engine').textContent=v.engine||'Local AI'
 $('learn').textContent=v.mode==='Strict'?'Strict · Fixed threshold 55':!v.active?'Waiting for a stream':v.learned<60?'Learning '+v.learned+'/60':'Personalized threshold · '+(v.baselineSamples||0)+' samples'
 if(!v.active||v.paused)points=[]
 else points=points.filter(p=>Date.now()-p.t<90000).concat({t:Date.now(),score:v.score||0,threshold:v.threshold||0})
 draw()
}
function resetChat(){
 $('chat').replaceChildren()
 row('chat',$('preview').checked?'Waiting for messages':'Messages hidden','Enable the preview to see filtered chat here. Messages stay in memory only.').id='notice'
 if($('preview').checked)$('notice').lastChild.textContent='New messages will appear here.'
}
function syncControls(){
 const pub=!!watching?.native
 $('badge').textContent=running?(pub?'●   PUBLIC TWITCH':'●   LOCAL VIDEO'):'●   STANDBY'
 $('badge').classList.toggle('public',pub)
 $('account').disabled=pub||changing
 for(const k of ['mode','timing','dest'])$(k).disabled=changing
 if(watching){
  $('mode').value=watching.mode
  $('timing').selectedIndex=watching.adaptive?0:watching.delay===30?2:1
  $('dest').selectedIndex=pub?1:0
 }
}
function controls(b){
 if(b)summary.textContent=summary.title=""
 running=b
 $('channel').disabled=$('recentButton').disabled=b
 hideRecents();syncControls()
 $('start').textContent=b?'Stop watching':'Start watching'
 $('player').disabled=$('sound').disabled=!b
 $('clip').disabled=true
 muted=true;$('sound').textContent='Unmute'
 $('elapsed').textContent=''
 resetChat()
}
window.addEventListener('started',({detail:s})=>{
 watching=s
 localStorage.recentChannels=JSON.stringify([s.channel,...recentList().filter(n=>n!==s.channel)].slice(0,12))
 localStorage.last=s.channel
 controls(true);note('Opening '+s.channel+(s.native?' · Public Twitch':' · Local recording'));refresh()
})
window.addEventListener('ended',()=>{watching=null;controls(false);render();note($('status').textContent)})
window.addEventListener('snapshot',({detail:{state:v,s,chat}})=>{
 if(!running)return
 const label=v.paused?'Waiting for playback or ad break to end':v.warm?'Learning for '+v.warm+'s':v.pending?'Reviewing highlight':v.until?'Collecting reactions':'Watching'
 $('status').textContent=label+' · '+s.channel
 $('elapsed').textContent=new Date(Date.now()-s.started).toISOString().slice(11,19)
 $('clip').disabled=!!(changing||v.paused||v.pending||v.cooldown||!v.seconds)
 render(v.paused?{active:true,paused:true,count:v.count,engine:v.engine,mode:v.mode,threshold:v.threshold,adaptive:v.adaptive,delay:v.delay}:v)
 const breakdown=Object.entries(v.skips||{})
 const skipped=breakdown.reduce((n,[,count])=>n+count,0)
 summary.textContent=skipped||v.rescued?skipped+' skipped · '+(v.rescued||0)+' recovered':''
 summary.title=breakdown.map(([reason,count])=>count+' × '+reason).join(' • ')
 note(v.note)
 if(chat?.length&&$('preview').checked){
  $('notice')?.remove()
  for(const line of chat)row('chat',line.author,line.body)
 }
})
async function refresh(){
 const items=(await history()).filter(x=>!login()||login()===x.channel).slice(0,30)
 $('history').replaceChildren()
 if(!items.length)row('history','No clips yet','Saved clips for this channel will appear here.')
 for(const item of items.reverse()){
  const details=[Number.isFinite(item.date)&&new Date(item.date).toLocaleString(),Number.isFinite(item.duration)&&Math.round(item.duration)+'s',Number.isFinite(item.score)&&'Score '+item.score].filter(Boolean)
  const article=row('history',details.join(' · ')||item.channel,item.url?'':item.title||'Untitled')
  if(item.url){
   const a=el('button',item.title+' ↗');a.className='link';a.onclick=()=>host('link',item.url);article.append(a)
  }else article.append(el('br',''))
  if(!item.id)continue
  for(const n of [1,-1]){
   const b=el('button',n===1?'Good clip':'Miss')
   if(item.rating===n)b.className='selected'
   b.onclick=async()=>{await rate(item.id,item.rating===n?0:n);refresh()}
   article.append(b)
  }
 }
}
window.addEventListener('record',refresh)
window.addEventListener('resize',draw)
$('channel').onchange=refresh
$('folder').onclick=()=>host('folder')
$('pin').onchange=()=>host('pin',$('pin').checked?'yes':'no')
$('preview').onchange=()=>{setPreview($('preview').checked);resetChat()}
$('player').onclick=()=>host('focus')
$('sound').onclick=()=>{muted=!muted;host('mute',muted?'yes':'no');$('sound').textContent=muted?'Unmute':'Mute'}
$('clip').onclick=()=>{manual();$('clip').disabled=true}
const auth=cmd=>platform.runtime.sendMessage({to:'clipAuth',cmd})
async function check(){
 account=await auth('status')
 $('account').textContent=account.login?'Twitch · '+account.login:'Connect Twitch'
 $('signin').textContent=account.saved?'Disconnect':'Sign in with Twitch'
 $('help').hidden=!!account.saved
 $('result').textContent=account.error||(account.saved?'Connected as '+account.login+(account.renewable?' · Automatic renewal on':' · Reconnect to enable renewal.'):'')
 $('result').style.color=account.renewable&&!account.error?'var(--mint)':'var(--coral)'
}
window.addEventListener('twitch-status',()=>{if(!controller)check().catch(()=>{})})
$('account').onclick=async()=>{await check();$('setup').showModal();if(!account.saved&&!controller)$('signin').click()}
$('close').onclick=()=>$('setup').close()
$('setup').onclose=()=>{controller?.abort();$('code').textContent=''}
$('signin').onclick=async()=>{
 $('signin').disabled=true
 try{
  if(account.saved){await auth('disconnect');await check();return}
  controller=new AbortController()
  $('result').textContent='Requesting a code…'
  await connect(twitchClientId,(link,code)=>{
   $('code').textContent=code
   $('result').textContent='Approve on Twitch. If asked, enter the code above at twitch.tv/activate.'
   $('result').style.color='var(--mint)'
   host('activate',link).catch(()=>{})
  },controller.signal,true)
  $('code').textContent='';await check()
 }catch(e){
  $('code').textContent=''
  if(e.name!=='AbortError'){$('result').style.color='var(--coral)';$('result').textContent=e.message}
 }finally{controller=null;$('signin').disabled=false}
}
async function confirmPublic(channel){
 await check()
 if(!account.login){$('setup').showModal();return false}
 return confirm('Publish clips automatically on '+channel+' as '+account.login+'? Stop any extension watcher for this channel first.')
}
const selectedDelay=()=>$('timing').selectedIndex===2?30:10
function persistSettings(){
 localStorage.mode=$('mode').value;localStorage.timing=$('timing').selectedIndex
}
async function changeSetting(e){
 if(!watching){persistSettings();return}
 const current=watching
 const mode=$('mode').value,adaptive=!$('timing').selectedIndex,pub=!!$('dest').selectedIndex
 const label=e.target.selectedOptions[0].textContent
 changing=true
 for(const k of ['mode','timing','dest','clip','account'])$(k).disabled=true
 try{
  if(pub&&!current.native&&!await confirmPublic(current.channel))return
  if(watching!==current)return
  if(pub!==current.native)note('Switching to '+label+' after any clip in progress.')
  await configure(mode,adaptive,pub,account.login,selectedDelay())
  persistSettings()
  note('Now using '+label+' for new clips.')
 }catch(err){note(err.message)}
 finally{changing=false;syncControls()}
}
for(const key of ['mode','timing','dest'])$(key).onchange=changeSetting
$('start').onclick=async()=>{
 $('start').disabled=true
 try{
  if(running)return await stop()
  const channel=login(),pub=!!$('dest').selectedIndex
  if(pub&&!await confirmPublic(channel))return
  persistSettings()
  $('channel').value=channel
  await start(channel,$('mode').value,pub,!$('timing').selectedIndex,account.login,selectedDelay())
 }catch(e){$('status').textContent=e.message;note(e.message)}
 finally{$('start').disabled=false}
}
$('channel').value=localStorage.last||'theburntpeanut'
$('mode').value=localStorage.mode||'Sensitive'
$('timing').selectedIndex=Number(localStorage.timing||0)
controls(false);render();refresh()
await boot()
if(!await host('init')){
 $('toTray').checked=localStorage.closeToTray!=='no'
 $('toTray').onchange=()=>{
  localStorage.closeToTray=$('toTray').checked?'yes':'no'
  host('toTray',localStorage.closeToTray)
 }
 await host('toTray',$('toTray').checked?'yes':'no')
 $('tray').onclick=()=>host('tray')
 $('quit').onclick=()=>{if(!running||confirm('Stop watching and exit EHKOAI Clip Sense?'))host('quit')}
 $('update').onclick=async()=>{
  $('update').disabled=true
  $('updateStatus').textContent='Checking GitHub…'
  try{$('updateStatus').textContent=await host('update')}
  catch(e){$('updateStatus').textContent='Update check failed.';note(e.message)}
  finally{$('update').disabled=false}
 }
 $('status').textContent='Ready to watch'
 note('Choose a channel and start watching. The player opens muted.')
 await check()
}
