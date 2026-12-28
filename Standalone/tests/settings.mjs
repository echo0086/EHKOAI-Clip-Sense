import assert from 'node:assert/strict'
import {Detector,thresholdFor} from '../app/detect.js'
import {schedule,cancelClip} from '../app/timing.js'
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
}finally{globalThis.setTimeout=originalTimer;Date.now=originalNow}
console.log('Mode changes retain the channel baseline and cooldown. Queued clips retain timing.')
