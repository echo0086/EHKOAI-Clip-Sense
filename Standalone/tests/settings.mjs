import assert from 'node:assert/strict'
import {Detector,thresholdFor} from '../app/detect.js'
import {schedule,cancelClip,targetSeconds} from '../app/timing.js'
for(const score of [0,30,80,100]){
 const strict=new Detector('Strict',{scores:Array(600).fill(score)})
 assert.equal(strict.target,55)
 for(let i=0;i<100;i++)assert.equal(strict.step({db:-25}).threshold,55)
}
const profile={scores:Array(90).fill(25)}
const d=new Detector('Sensitive',profile)
d.candidates=4
d.last=18
d.streak=1
d.setMode('Strict')
assert.equal(d.policy.align,3)
assert.equal(d.target,thresholdFor('Strict',profile.scores))
assert.equal(d.streak,0)
assert.equal(d.candidates,4)
assert.equal(d.last,18)
assert.equal(d.profile,profile)
assert.throws(()=>d.setMode('Unknown'))
const originalTimer=globalThis.setTimeout
const originalNow=Date.now
try{
 let now=100000,calls=0,check
 Date.now=()=>now
 globalThis.setTimeout=fn=>{check=fn;return 0}
 const s={rect:true,adaptive:false,state:{kind:'conversation',ongoing:true}}
 schedule(s,'Voice',()=>calls++)
 s.adaptive=true
 assert.equal(s.state.until,now+10000)
 now+=10000
 s.pulse=now
 check()
 assert.equal(calls,1)
 schedule(s,'Voice',()=>calls++)
 assert.equal(s.state.until,now+8000)
 s.adaptive=false
 now+=8000
 s.pulse=now
 check()
 assert.equal(calls,1)
 assert.equal(s.state.until,now+1000)
 cancelClip(s)
 s.delay=30
 const trigger=now
 schedule(s,'Voice',()=>calls++)
 assert.equal(s.state.until,trigger+30000)
 s.delay=10
 now+=30000
 s.pulse=now
 check()
 assert.equal(calls,2)
 assert.equal(targetSeconds({time:trigger,preRoll:20},now+3000),53)
 s.delay=30
 schedule(s,'Manual',()=>calls++)
 assert.equal(calls,3)
}finally{globalThis.setTimeout=originalTimer;Date.now=originalNow}
console.log('Mode changes retain the channel baseline and cooldown. Queued clips retain timing.')
const {Editor}=await import('../app/editor.js')
const input={s:{delay:30},audioHistory:[],historySize:0,recognizer:{push(){}},call:async()=> 'the pizza arrived at the door'}
const silence=new Float32Array(16000)
const tone=Float32Array.from(silence,(_,i)=>Math.sin(i*.2)*.03)
for(let i=0;i<50;i++)Editor.prototype.audio.call(input,i===20?tone:silence)
assert.equal(input.historySize,45*16000)
assert.equal(await Editor.prototype.dialogue.call(input,50,'quiet',20000),'the pizza arrived at the door')
assert.equal(await Editor.prototype.dialogue.call(input,50,'quiet'),'quiet')
console.log('Delayed speech replay kept the original trigger.')
