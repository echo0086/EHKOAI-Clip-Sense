let mockStore="null"
globalThis.window={host:async(cmd,d)=>cmd==='read'?mockStore:mockStore=cmd==='save'?d:'null'}
import assert from 'node:assert/strict'
import {getAuth,initAuth,live,publish,connect} from '../app/twitch.js'
import {readAccount} from '../app/vault.js'
const mockSession={},alarms=new Map(),lost=[]
const hooks={},on=name=>({addListener:fn=>hooks[name]=fn})
const settings='chrome-extension://mock/settings.html'
globalThis.platform=globalThis.chrome={
 storage:{session:{
  async get(keys){return Object.fromEntries([keys].flat().map(k=>[k,structuredClone(mockSession[k])]))},
  async remove(keys){for(const k of [keys].flat())delete mockSession[k]},
  async set(obj){Object.assign(mockSession,structuredClone(obj))}
 }},
 runtime:{
  getURL:path=>'chrome-extension://mock/'+path,
  sendMessage:m=>new Promise(resolve=>hooks.message(m,{url:settings},resolve)),
  onMessage:on('message'),onStartup:on('startup'),onInstalled:on('install')
 },
 alarms:{onAlarm:on('alarm'),async get(k){return alarms.get(k)},async create(k,v){alarms.set(k,v)},async clear(k){alarms.delete(k)}}
}
const action=cmd=>chrome.runtime.sendMessage({to:'clipAuth',cmd})
const client='testpublicid',login='testviewer'
let denied=false,offline=false,refreshes=0,revoke=0,rejected=0,posts=0,duration,title,scope=true,failAfterRefresh=false
let blockRefresh=false,temporary401=false;const events={};window.addEventListener=(k,fn)=>events[k]=fn;let valid='first',refresh='R+0=&/?'
const stream={type:'live',user_login:'channel',user_id:'222',id:'333',user_name:'Channel'}
const source={channel:'channel',streamId:'333',broadcaster:'222',login,duration:42.4,aiTitle:'A surprise in overtime'}
const wait=global.setTimeout
global.setTimeout=fn=>queueMicrotask(fn)
globalThis.fetch=async(u,o)=>{
 const url=new URL(u)
 const ok=obj=>Response.json(obj),bad=(status,message)=>Response.json({message},{status})
 if(offline)throw new TypeError('Disconnected')
 if(url.pathname==='/oauth2/device')return ok({verification_uri:'https://www.twitch.tv/activate',device_code:'mock',user_code:'mock',expires_in:60,interval:5})
 if(url.pathname==='/oauth2/token'){
  const params=new URLSearchParams(String(o.body))
  assert(!params.has('client_secret'))
  if(params.has('device_code'))return ok({access_token:valid,refresh_token:refresh})
  assert.equal(params.get('grant_type'),'refresh_token')
  assert.equal(params.get('client_id'),client)
  assert.equal(params.get('refresh_token'),refresh)
  if(blockRefresh)return bad(403,'Temporarily blocked');if(denied)return bad(400,'Invalid refresh token')
  refreshes++
  valid='next'+refreshes
  refresh='R+'+refreshes+'=&/?'
  if(failAfterRefresh)offline=true
  return ok({access_token:valid,refresh_token:refresh})
 }
 if(url.pathname==='/oauth2/validate'){
  if(temporary401||o.headers.Authorization!=='OAuth '+valid)return bad(401,'Invalid access token')
  return ok({client_id:client,login,expires_in:14400,scopes:scope?['clips:edit']:[]})
 }
 if(url.pathname==='/oauth2/revoke'){
  assert.equal(o.body.get('token'),valid)
  revoke++
  return new Response(null,{status:200})
 }
 if(o.headers.Authorization!=='Bearer '+valid)return bad(401,'Expired')
 if(url.pathname==='/helix/streams')return ok({data:[stream]})
 assert.equal(url.pathname,'/helix/clips')
 if(o.method==='POST'){
  if(rejected){rejected--;return bad(401,'Expired')}
  posts++
  duration=+url.searchParams.get('duration')
  title=url.searchParams.get('title')
 }
 return ok({data:[{id:'Fake',title}]})
}
initAuth(async message=>lost.push(message))
assert.equal(await getAuth(),null)
assert.equal(hooks.message({to:'clipAuth',cmd:'disconnect'},{url:'https://www.twitch.tv/'},()=>{}),undefined)
const loginNow=()=>connect(client,()=>{},undefined,true)
assert.equal(await loginNow(),login)
assert.equal(mockSession.auth.login,login)
assert(!mockSession.auth.refresh)
assert.equal((await action('status')).renewable,true)
assert.equal(alarms.get('validate').periodInMinutes,55)
delete mockSession.auth;delete mockSession.authAt;alarms.clear()
hooks.startup()
assert.equal((await getAuth()).login,login)
assert(alarms.has('validate'))
const old=await getAuth()
valid='stale'
await Promise.all([live({...old},'channel'),live({...old},'channel'),getAuth(true)])
assert.equal(refreshes,1)
assert.equal((await readAccount()).refresh,refresh)
assert.equal((await getAuth()).token,valid)
valid='stale';failAfterRefresh=true
await assert.rejects(getAuth(true),/temporarily/)
assert.equal((await readAccount()).refresh,refresh)
assert.equal(lost.length,0)
assert(alarms.has('authRetry'))
offline=failAfterRefresh=false
assert.equal((await getAuth()).token,valid)
assert.equal(refreshes,2)
rejected=1
const saved=await publish(await getAuth(),source,[],'Manual',async()=>true)
assert.equal(saved.title,source.aiTitle);assert.equal(duration,42.4);assert.equal(posts,1)
await publish(await getAuth(),{...source,duration:250,aiTitle:'https://example.test'},[],'Manual',async()=>true)
assert.equal(duration,60);assert.equal(title,'Untitled')
await publish(await getAuth(),{...source,aiTitle:'Untitled',recent:['Untitled']},[],'Voice',async()=>true)
assert.equal(title,'Untitled')
await assert.rejects(publish(await getAuth(),{...source,recent:[source.aiTitle]},[],'Voice',async()=>true),/repeated title/)
assert(alarms.has('authExpiry'))
valid='expired-again';blockRefresh=true
await assert.rejects(getAuth(true),/temporarily/)
assert.equal((await readAccount()).refresh,refresh)
blockRefresh=false;temporary401=true
await assert.rejects(getAuth(true),/temporarily/)
assert.equal((await readAccount()).refresh,refresh)
const countAfterRotation=refreshes
temporary401=false
events.online()
assert.equal((await getAuth()).token,valid)
assert.equal(refreshes,countAfterRotation)
assert(!alarms.has('authRetry'))
const host=window.host
let writeFail=true
window.host=async(cmd,data)=>{
 if(cmd==='save'&&writeFail)throw Error('disk busy')
 return host(cmd,data)
}
valid='expired-on-save'
await assert.rejects(getAuth(true),/temporarily/)
writeFail=false
const countAfterWrite=refreshes
assert.equal((await getAuth()).token,valid)
assert.equal(refreshes,countAfterWrite)
assert.equal((await readAccount()).refresh,refresh)
const beforeWake=refreshes
mockSession.auth.expiresAt=Date.now()-1
valid='expired-during-sleep'
events.focus()
assert.equal((await getAuth()).token,valid)
assert.equal(refreshes,beforeWake+1)
assert((await action('disconnect')).revoked)
assert.equal(revoke,1);assert.equal(await getAuth(),null);assert.equal(await readAccount(),null);assert(!alarms.has('validate'))
await loginNow()
valid='old';denied=true
await assert.rejects(getAuth(true),/expired/)
assert.equal(await getAuth(),null)
assert(lost.at(-1).includes('expired'))
denied=false
await loginNow();scope=false
await assert.rejects(getAuth(true),/permission/)
assert.equal(await getAuth(),null)
global.setTimeout=wait
console.log('Passed mock storage, worker persistence, startup validation, concurrent refresh, interrupted validation recovery, publish retry, title/duration bounds, disconnect and invalidation')





