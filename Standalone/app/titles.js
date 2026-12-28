export const fallbackTitle='Untitled'
// One gate for every title, including retries, local filenames and manual clips.
const stats=/[0-9%#@<>_\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]|https?:|www\.|[·|]|\b(?:chat\w*|messages?|viewers?|viewership|audience|emotes?|votes?|subscribers?|follows?|followers?|comments?|hundreds?|thousands?|millions?|people watching|people typing|people in the room|typing speed|number of people|watching live|engagement|popularity|metrics?|volumes?|decibels?|db|loudness|audio levels?|speech detected|voice activity|thresholds?|triggers?|confidence|scores?|points?|spikes?|surges?|percent\w*|peak|rates?|timestamps?|utc|seconds?|minutes?|hours?|fps|AI|Qwen|Whisper|Twitch|ClipSense|stream(?:er)?|highlights?|clip requests?)\b/i
export const hasStats=t=>stats.test(t)
export const acceptable=t=>typeof t==='string'&&t.trim().length>=5&&t.length<=80&&!hasStats(t)
export function titleFor(stream,frames,reason,recent=[]){
 const events=frames.slice(-22)
 const has=k=>events.reduce((sum,e)=>sum+(Number(e[k])||0),0)>=2
 const laugh=has('funny')||events.some(e=>e.audioLaugh)||/laugh|giggle|chuckle|snicker/i.test(reason)
 const shout=events.some(e=>e.audioShout)||/shout|scream|yell|whoop|bellow/i.test(reason)
 const choices=[]
 const add=(...titles)=>choices.push(...titles)
 if(has('clutch')&&!has('fail')&&['1v5','1v4','1v3','1v2'].some(has))add('Last one alive and still pulled it off','Never count the last player out')
 if(has('aim')&&has('clutch'))add('That headshot saved the round')
 if(has('scare')&&laugh)add('Still laughing about that jump scare','That jump scare was personal')
 if(has('scare')&&shout)add('That jump scare got a proper scream')
 if(has('boss')&&has('win'))add('Finally put that boss in the ground','That boss is somebody else’s problem now')
 if(has('overtime')&&has('win'))add('Had to take it to overtime')
 if(has('comeback')&&has('win'))add('So much for calling it early')
 if(has('clutch')&&!has('fail'))add('How did they pull that off?','Somehow pulled off the clutch')
 if(has('aim'))add('That headshot looked personal')
 if(has('bug'))add('Pretty sure the game isn’t supposed to do that')
 if(has('save'))add('How did that save work?')
 if(has('story')&&laugh)add('Couldn’t even finish the story')
 if(has('joke')&&laugh)add('Took a while to get the joke')
 if(has('food'))add('Time for the taste test')
 if(has('ace'))add('Might as well take the whole team')
 if(has('record'))add('Did that just break the record?')
 if(has('fail')&&laugh)add('All you can do is laugh')
 if(has('fail'))add('Well, that was the plan anyway')
 if(has('win')&&!has('fail'))add('That’s how you close it out')
 if(shout&&laugh)add('Somewhere between screaming and laughing')
 if(laugh)add('Tried so hard to keep a straight face','There goes the straight face','Couldn’t hold it together')
 if(shout)add('So much for keeping it down','That came straight from the lungs')
 if(has('shock'))add('Wait, did that actually happen?','Had to look twice')
 add('Hang on, run that back','Hold up, what just happened?','I need to see that again','Wait for it')
 const valid=choices.filter(acceptable)
 return valid.find(t=>!recent.includes(t))||valid.reduce((a,b)=>recent.indexOf(a)>recent.indexOf(b)?a:b)
}


