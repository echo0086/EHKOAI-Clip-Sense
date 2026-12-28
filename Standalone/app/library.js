import {applyFeedback} from './detect.js'
const storage=platform.storage.local
let pending=Promise.resolve()
export function update(action){
 const task=pending.then(action)
 pending=task.catch(()=>{})
 return task
}
export const profileKey=channel=>'learning:'+channel.toLowerCase()
export async function load(channel){
 const key=profileKey(channel)
 return (await storage.get(key))[key]||{}
}
export async function learn(channel,profile){
 const data=await load(channel)
 await storage.set({[profileKey(channel)]:{...profile,feedback:data.feedback||{}}})
}
export async function library(m,notify){
 const {items=[]}=await storage.get('items')
 if(m.cmd==='record'){
  const {channel,title,url,duration,kind,score,features}=m.item
  items.unshift({channel,title,url,duration,kind,score,features,date:Date.now(),rating:0,id:crypto.randomUUID()})
  items.splice(100)
  await storage.set({items})
 }else if(m.cmd==='rate'){
  const item=items.find(x=>x.id===m.id)
  if(!item||![-1,0,1].includes(m.rating))throw Error('Invalid rating')
  const p=applyFeedback(await load(item.channel),item.features,m.rating-item.rating)
  item.rating=m.rating
  await storage.set({items,[profileKey(item.channel)]:p})
  await notify(item.channel,{cmd:'feedback',feedback:p.feedback})
 }else if(m.cmd==='reset'){
  if(!/^[a-z0-9_]+$/i.test(m.channel))throw Error('Invalid channel')
  for(const item of items)if(item.channel.toLowerCase()===m.channel.toLowerCase())item.rating=0
  await storage.set({items,[profileKey(m.channel)]:{}})
  await notify(m.channel,{cmd:'reset'})
 }
 return {items}
}

