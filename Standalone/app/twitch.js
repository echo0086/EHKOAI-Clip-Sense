import {readAccount,remember,forget} from './vault.js'
const oauth='https://id.twitch.tv/oauth2/'
const session=()=>platform.storage.session
async function json(url,options){
 const res=await fetch(url,{...options,signal:AbortSignal.timeout(10000)})
 const body=await res.json().catch(()=>({}))
 if(!res.ok)throw Object.assign(Error('Twitch '+res.status+' · '+(body.message||body.error||'Request failed')),{status:res.status})
 return body
}
const expired=message=>Object.assign(Error(message||'Twitch access expired. Reconnect in Twitch setup.'),{expired:true})
export async function validate(auth){
 if(!auth)throw Error('Connect Twitch in settings first.')
 const data=await json(oauth+'validate',{headers:{Authorization:'OAuth '+auth.token}})
 if(!data.client_id||!Array.isArray(data.scopes)||!data.login)throw Error('Incomplete Twitch validation response.')
 if(data.client_id!==auth.client||!data.scopes.includes('clips:edit'))throw expired('Reconnect Twitch with clip permission.')
 if(auth.login&&data.login!==auth.login)throw expired('Twitch account changed. Reconnect and restart watching.')
 auth.expiresAt=Number.isFinite(data.expires_in)&&data.expires_in>0?Date.now()+data.expires_in*1000:0
 return data.login
}

// Public Twitch clients rotate single-use refresh tokens. Serialize all writes in the worker.
let serial=Promise.resolve(),onLost=async()=>{},pendingSave=null,retryMessage=''
function notify(){window.dispatchEvent?.(new Event('twitch-status'))}
function enqueue(fn){
 const task=serial.then(fn)
 serial=task.catch(()=>{})
 return task
}
async function clearAccount(message){
 await forget()
 pendingSave=null;retryMessage=message
 await session().remove(['auth','authAt'])
 await platform.alarms.clear('validate')
 await platform.alarms.clear('authRetry')
 await platform.alarms.clear('authExpiry')
 await onLost(message)
 notify()
}
async function scheduleValidation(){
 if(!await platform.alarms.get('validate'))await platform.alarms.create('validate',{periodInMinutes:55})
}
async function cache(account){
 const auth={client:account.client,login:account.login,token:account.token,expiresAt:account.expiresAt}
 await session().set({auth,authAt:Date.now()})
 retryMessage=''
 await platform.alarms.clear('authRetry')
 await platform.alarms.clear('authExpiry')
 if(auth.expiresAt)await platform.alarms.create('authExpiry',{delayInMinutes:Math.max(1,(auth.expiresAt-Date.now()+1000)/60000)})
 await scheduleValidation()
 notify()
 return auth
}
async function saveRenewal(account){
 pendingSave=account
 await remember(account)
 pendingSave=null
}
async function rotate(account){
 if(!account.refresh)throw expired('Reconnect using a Public Twitch app to stay signed in.')
 let pair
 try{
  pair=await json(oauth+'token',{method:'POST',body:new URLSearchParams({grant_type:'refresh_token',client_id:account.client,refresh_token:account.refresh})})
 }catch(e){
  if(/client[_ ]secret/i.test(e.message))throw expired('Use a Public Twitch app for automatic renewal. Never enter a client secret.')
  if([400,401,403].includes(e.status)&&/invalid[_ ]grant|(?:invalid|expired|revoked) refresh token|refresh token (?:is |has )?(?:invalid|expired|revoked)/i.test(e.message))throw expired()
  throw e
 }
 if(!pair.access_token)throw Error('Twitch did not return a renewed token. Try again.')
 const next={...account,token:pair.access_token,refresh:pair.refresh_token||account.refresh,renewedAt:Date.now()}
 // Save the rotation before validation so a network outage does not lose the new pair.
 await saveRenewal(next)
 return next
}
async function restore(force,failed){
 const {auth,authAt}=await session().get(['auth','authAt'])
 if(auth&&!force&&!pendingSave&&Date.now()-authAt<55*60000&&(!auth.expiresAt||Date.now()<auth.expiresAt)&&failed?.token!==auth.token)return auth
 try{
  if(pendingSave)await saveRenewal(pendingSave)
  let account=await readAccount()
  if(!account)return null
  if(failed&&(failed.client!==account.client||failed.login!==account.login))throw Error('Twitch account changed. Restart watching.')
  try{
   if(failed?.token===account.token)throw Object.assign(Error(),{status:401})
   await validate(account)
  }catch(e){
   if(e.status!==401)throw e
   await session().remove('authAt')
   // Let a just-issued token propagate before consuming the next single-use refresh.
   if(auth?.token!==account.token&&Date.now()-account.renewedAt<60000)throw e
   account=await rotate(account)
   await validate(account)
  }
  return await cache(account)
 }catch(e){
  if(e.expired){await clearAccount(e.message);throw e}
  await session().remove('authAt')
  retryMessage=pendingSave?'Waiting to save the renewed Twitch sign-in. Keep the app open.':'Twitch sign-in will retry automatically.'
  await platform.alarms.create('authRetry',{delayInMinutes:2})
  notify()
  throw Error('Twitch is temporarily unavailable. '+retryMessage)
 }
}
export const getAuth=(force=false)=>enqueue(()=>restore(force))
async function accept(account){
 if(!account?.token||!account?.client)throw Error('Incomplete Twitch sign-in.')
 if(await readAccount())throw Error('Disconnect the current Twitch account before signing in again.')
 account.login=await validate(account)
 await remember(account)
 await cache(account)
 await session().remove('error')
 return {login:account.login,renewable:!!account.refresh}
}
async function disconnect(){
 const account=await readAccount().catch(()=>null)||(await session().get('auth')).auth
 await clearAccount('')
 if(!account)return {revoked:true}
 try{
  const res=await fetch(oauth+'revoke',{method:'POST',body:new URLSearchParams({client_id:account.client,token:account.token}),signal:AbortSignal.timeout(10000)})
  return {revoked:res.ok}
 }catch{return {revoked:false}}
}
async function accountStatus(){
 const account=await readAccount().catch(()=>({unreadable:true}))
 if(account?.unreadable)return {saved:true,error:'Sign-in storage could not be read. Disconnect and reconnect.'}
 const {auth,authAt}=await session().get(['auth','authAt'])
 return {saved:!!(auth||account),login:auth?.login||account?.login,renewable:!!account?.refresh,verified:!!authAt,error:retryMessage}
}
export function initAuth(lost){
 onLost=lost
 const check=(force=false)=>getAuth(force).catch(()=>{})
 platform.runtime.onStartup.addListener(()=>check(true))
 platform.runtime.onInstalled.addListener(()=>check(true))
 platform.alarms.onAlarm.addListener(({name})=>{if(['validate','authRetry','authExpiry'].includes(name))check()})
 window.addEventListener?.('online',()=>check())
 window.addEventListener?.('focus',()=>check())
 platform.runtime.onMessage.addListener((m,s,reply)=>{
  if(m.to!=='clipAuth'||s.url!==platform.runtime.getURL('settings.html'))return
  enqueue(async()=>{
   if(m.cmd==='save')return accept(m.account)
   if(m.cmd==='disconnect')return disconnect()
   if(m.cmd==='status')return accountStatus()
   throw Error('Unsupported account action.')
  }).then(reply,e=>reply({error:e.message}))
  return true
 })
 check()
}
async function deviceSignIn(client,show,signal){
 const scopes='clips:edit'
 const grant=await json(oauth+'device',{method:'POST',body:new URLSearchParams({client_id:client,scopes})})
 const link=new URL(grant.verification_uri)
 if(link.origin!=='https://www.twitch.tv'||link.pathname!=='/activate'||!grant.user_code||!grant.device_code)throw Error('Unexpected Twitch activation details. Please retry.')
 signal?.throwIfAborted()
 show(link.href,grant.user_code)
 let delay=Math.max(5,Number(grant.interval)||5)*1000
 const end=Date.now()+1000*Number(grant.expires_in)
 while(Date.now()+delay<end){
  await new Promise(resolve=>setTimeout(resolve,delay))
  signal?.throwIfAborted()
  try{
   return await json(oauth+'token',{method:'POST',body:new URLSearchParams({client_id:client,scopes,device_code:grant.device_code,grant_type:'urn:ietf:params:oauth:grant-type:device_code'})})
  }catch(e){
   if(/authorization_pending/i.test(e.message))continue
   if(/slow_down/i.test(e.message)){delay+=5000;continue}
   if(/client[_ ]secret/i.test(e.message))throw Error('Twitch requires a secret for this registration. Use a Public Twitch app and its Client ID. Never paste a secret here.')
   throw e
  }
 }
 throw Error('The Twitch activation code expired. Try again.')
}
export async function connect(client,show,signal,device=false){
 if(!/^[a-z0-9]{10,64}$/i.test(client))throw Error('Enter the Client ID from Twitch.')
 const result=await deviceSignIn(client,show,signal)
 signal?.throwIfAborted()
 if(!result?.access_token)throw Error('Twitch did not return an access token.')
 const reply=await platform.runtime.sendMessage({to:'clipAuth',cmd:'save',account:{client,token:result.access_token,refresh:result.refresh_token}})
 if(!reply?.login)throw Error(reply?.error||'Could not save Twitch sign-in.')
 return reply.login
}
async function api(auth,path,params,method='GET',beforeRetry){
 const request=async()=> (await json('https://api.twitch.tv/helix/'+path+'?'+new URLSearchParams(params),{method,headers:{'Client-Id':auth.client,Authorization:'Bearer '+auth.token}})).data[0]
 try{return await request()}catch(e){
  // Only a definite authorization failure can be retried. Never replay an ambiguous POST.
  if(e.status!==401)throw e
  const renewed=await enqueue(()=>restore(false,auth))
  if(!renewed||renewed.client!==auth.client||renewed.login!==auth.login)throw expired()
  if(beforeRetry&&!await beforeRetry())throw Error('Stopped before publishing.')
  auth.token=renewed.token
  return request()
 }
}
export async function live(auth,channel){
 const stream=await api(auth,'streams',{user_login:channel})
 if(!stream||stream.type!=='live'||stream.user_login.toLowerCase()!==channel.toLowerCase())throw Error('This channel is not live on Twitch.')
 return stream
}
import {titleFor,acceptable,fallbackTitle} from './titles.js'
export {titleFor}
export async function publish(auth,source,events,reason,stillActive){
 const stream=await live(auth,source.channel)
 if(stream.id!==source.streamId||stream.user_id!==source.broadcaster||auth.login!==source.login)throw Error('Stream or account changed. Restart watching.')
 const suggested=typeof source.aiTitle==='string'?source.aiTitle.trim():''
 const safe=acceptable(suggested)
 if(reason!=='Manual'&&suggested!==fallbackTitle&&source.recent?.includes(suggested))throw Error('Skipped · repeated title')
 const title=safe?suggested:fallbackTitle
 const duration=Number.isFinite(source.duration)?Math.max(5,Math.min(60,Math.round(source.duration*10)/10)):30
 if(!await stillActive(title))throw Error('Stopped before publishing.')
 const clip=await api(auth,'clips',{broadcaster_id:stream.user_id,duration,title},'POST',()=>stillActive(title))
 if(!clip?.id)throw Error('Twitch did not return a clip ID.')
 for(let i=0;i<7;i++){
  await new Promise(r=>setTimeout(r,2000))
  const saved=await api(auth,'clips',{id:clip.id})
  if(saved?.id===clip.id)return {title:saved.title||title,url:'https://clips.twitch.tv/'+encodeURIComponent(clip.id)}
 }
 throw Error('Twitch accepted the clip but it is still unconfirmed. Check your Clips Manager.')
}

