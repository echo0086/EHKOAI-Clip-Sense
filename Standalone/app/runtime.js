const bus=window.chrome.webview,requests=new Map(),alarms={},cache={}
let sequence=0,authHandler
window.host=(cmd,data='',extra={})=>new Promise((resolve,reject)=>{
 const id=++sequence
 const timer=setTimeout(()=>{requests.delete(id);reject(Error('No response from '+cmd))},cmd==='update'?600000:['title','verifyTitle'].includes(extra.task)?4200:extra.task==='review'?4000:15000)
 requests.set(id,m=>{clearTimeout(timer);requests.delete(id);if(m.error)reject(Error(m.error));else resolve(m.value)})
 bus.postMessage({id,cmd,data,...extra})
})
bus.addEventListener('message',({data})=>{if(data.id)requests.get(data.id)?.(data);else window.desktopEvent?.(data)})
function storage(local){
 return {
 async get(keys){return Object.fromEntries([keys].flat().map(k=>[k,local?JSON.parse(localStorage.getItem(k)??'null')??undefined:cache[k]]))},
 async set(obj){for(const [k,v] of Object.entries(obj))if(local)localStorage.setItem(k,JSON.stringify(v));else cache[k]=v},
 async remove(keys){for(const k of [keys].flat())if(local)localStorage.removeItem(k);else delete cache[k]}
 }}
let alarm
window.platform={}
platform.storage={local:storage(true),session:storage(false)}
platform.alarms={get:k=>alarms[k],clear:k=>{clearInterval(alarms[k]);delete alarms[k]},create(k,o){this.clear(k);alarms[k]=setInterval(()=>{if(!o.periodInMinutes)this.clear(k);alarm({name:k})},(o.periodInMinutes||o.delayInMinutes)*60000)},onAlarm:{addListener:f=>alarm=f}}
const noop={addListener(){}}
platform.runtime={getURL:v=>v,onInstalled:noop,onStartup:noop,onMessage:{addListener:f=>authHandler=f},sendMessage:m=>new Promise(resolve=>authHandler(m,{url:'settings.html'},resolve))}

