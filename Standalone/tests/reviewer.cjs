// Run with Node while the desktop watcher is idle. Uses only synthetic exchanges.
const {spawn}=require('node:child_process')
const {join}=require('node:path')
const assert=require('node:assert/strict')
const child=spawn(join(__dirname,'../../ClipSenseAI/ClipSenseAI-055.exe'),[],{windowsHide:true})
let id=0, buffer=Buffer.alloc(0)
const pending=new Map()
child.stdout.on('data',chunk=>{
 buffer=Buffer.concat([buffer,chunk])
 while(buffer.length>=4 && buffer.length>=4+buffer.readUInt32LE()){
  const end=buffer.readUInt32LE()+4
  const msg=JSON.parse(buffer.subarray(4,end))
  buffer=buffer.subarray(end)
  pending.get(msg.id)?.(msg.value)
  pending.delete(msg.id)
 }
})
function call(cmd,data=''){
 return new Promise((resolve,reject)=>{
  const key=++id
  const timer=setTimeout(()=>reject(Error(cmd+' timed out')),30000)
  pending.set(key,value=>{clearTimeout(timer);resolve(value)})
  const body=Buffer.from(JSON.stringify({cmd,id:key,data}))
  const header=Buffer.alloc(4)
  header.writeUInt32LE(body.length)
  child.stdin.write(Buffer.concat([header,body]))
 })
}
async function main(){
 assert.equal(await call('writerReady'),true)
 for(const [kind,earlier,later,expected] of [
  ['conversation','This shortcut will save us so much time. Trust me.','We just passed the same gas station for the third time. Great shortcut.','highlight'],
  ['gameplay','Last player alive against five opponents.','I just won the round solo! I got all five with one grenade!','highlight'],
  ['conversation','Do you want to play another round?','Yes, I am waiting for the menu to load.','routine'],
  ['gameplay','Hang on I need to adjust the brightness.','Okay that works. Now I can see the menu.','routine'],
  ['gameplay','Use my discount code at checkout.','Subscribe now to receive a discount on your purchase.','spam'],
  ['gameplay','','','unclear']
 ]){
  const input={earlier,later,replay:earlier+' '+later,visual:[],reactions:[],kind,recent:[]}
  const verdict=await call('review',JSON.stringify(input))
  assert.equal(verdict?.reason,expected)
  assert.equal(verdict.keep,expected==='highlight')
 }
 console.log('Six reviewer controls passed')
}
main().catch(err=>{console.error(err);process.exitCode=1}).finally(()=>child.stdin.end())
