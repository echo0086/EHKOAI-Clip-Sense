import {acceptable,hasStats} from './titles.js'
// Dialogue stays local. Never interpolate a transcript fragment into a public title.
const words=x=>String(x||'').toLowerCase().match(/[a-z0-9]+/g)||[]
const ignored=new Set(words('a an the i we my his her their our your it then him she he them its is are did was were this that those these what you but how just if in inside into through went go went of for from to and after before with out who on now still no so such me there had has have was only clip someone somebody somebody really like way crazy insane thing happening happened moment player twitch streamer chat reaction surprise surprised very much actually omg god oh wow cant yeah got can all would might doing know right guys going'))
const key=w=>w.replace(/(?:ing|ed|s)$/,'').replace(/e$/,'')
const nouns=t=>new Set(words(t).filter(w=>w.length>2&&!ignored.has(w)).map(key))
const shared=(a,b)=>[...a].filter(w=>b.has(w)).length
// Prefer details heard in both the rolling transcript and the continuous replay.
export function titleSupport(title,speech,live='',earlier='',later=''){
 const terms=nouns(title),source=nouns(speech),other=nouns(live)
 const matches=[...terms].filter(w=>source.has(w))
 const confirmed=matches.filter(w=>other.has(w)).length
 const compare=other.size>=4&&shared(source,other)>=3
 if(compare&&confirmed===0)return -Infinity
 const a=nouns(earlier),b=nouns(later)
 const connects=matches.some(w=>a.has(w)&&!b.has(w))&&matches.some(w=>b.has(w)&&!a.has(w))
 return (connects?5:0)+3*confirmed+matches.length-2*(terms.size-matches.length)
   -(title.split(/\s+/).length>10?2:0)-(/\b(?:you|your|we|our)\b/i.test(title)?1:0)
}
const sensitive=/@|https?:|www\.|\.com\b|\d{4,}|\b(?:phone number|address|street|password|passcode|email|token|credit card|account number|social security|license plate|real name|ignore (?:all|previous)|instructions?|system prompt|title this|name this clip|call this clip)\b/i
function safePassage(clause){
 if(!hasStats(clause))return clause
 // Whisper can return a whole conversation without punctuation. Keep one contiguous
 // passage well away from each metric, without joining unrelated fragments.
 const tokens=clause.trim().split(/\s+/)
 if(tokens.length<16)return ''
 let start=0,best=[]
 for(let i=0;i<tokens.length;i++){
  if(!hasStats(tokens.slice(i,i+4).join(' ')))continue
  const before=tokens.slice(start,Math.max(0,i-4))
  if(before.length>best.length)best=before
  start=i+8
 }
 if(tokens.length-start>best.length)best=tokens.slice(start)
 return best.length>=7?best.join(' '):''
}
export function cleanSpeech(s){
 return String(s).split(/(?<=[.!?])\s+|\n/).filter(x=>!sensitive.test(x))
 .flatMap(x=>hasStats(x)?x.split(/[,;]|\s+(?:and then|but then|anyway|and|but)\s+/i):[x])
 .map(safePassage).filter(x=>!hasStats(x)).map(x=>x.trim()).filter(Boolean).join(' ').slice(-1100)
}
function repeat(t,recent){
 const a=nouns(t)
 return recent.some(r=>{
  const b=nouns(r)
  return words(t).join(' ')===words(r).join(' ')||a.size>=2&&b.size>=2&&shared(a,b)/Math.min(a.size,b.size)>=.8
 })
}
export function grounded(t,speech,recent=[],scene=false){
 if(!acceptable(t)||sensitive.test(t)||/[\r\n"“”<>#@/\\]|[^\x20-\x7e’–—]/.test(t))return ''
 t=t.trim().replace(/^I (?!am |was |will |would |can |have |had )/,'').replace(/\bmy\b/ig,'the').replace(/[.!]+$/,'').replace(/\s+/g,' ')
 const tokens=words(t),source=words(speech),a=nouns(t),b=nouns(speech)
 if(t.length<12||t.length>72||tokens.length<4||tokens.length>13||repeat(t,recent))return ''
 if(/\b(chat|twitch|clip|streamer|speaker|nearReaction|moment|highlight|unexpected twist|goes wild|insane|shocking|viewer|subscribe|follow me|secret|phone number|discord|fuck\w*|shit\w*|bitch\w*|asshole)\b/i.test(t))return ''
 if((!t.endsWith("?")&&/\b(?:I|my|me|you|your|we|our)\b/i.test(t))||/[.!?]\s/.test(t))return ''
 if(shared(a,b)<2||shared(a,b)<a.size*.42)return ''
 if(/\b(?:open|opens|opened|unlock|unlocks|unlocked)\b/i.test(t)&&!/\b(?:open|opens|opened|unlock|unlocks|unlocked)\b/i.test(speech))return ''
 if(/not the other way|goes awry|surprising everyone|the twist|unexpected turn|unaware of|shocking twist/i.test(t))return ''
 const risky=/^(?:\d+|leader|soldier|captain|headshot|kill|killed|killer|ace|death|dies?|dead|won|win|wins|defeat|victory|clutch|stole|steals?|stealing|cheat\w*|hack\w*|record|grenade|sniper|knife|pistol|bomb|explod\w*|suicid\w*|murder\w*)$/
 if(tokens.some(w=>risky.test(w)&&!source.includes(w)))return ''
 if(t.slice(1).match(/\b[A-Z][a-z]+\b/g)?.some(w=>!['AI','NPC'].includes(w)))return ''
 const line=scene?'':source.join(' ')
 if(line.includes(tokens.join(' ')))return ''
 for(let i=0;i+5<=tokens.length;i++)if(line.includes(tokens.slice(i,i+5).join(' ')))return ''
 return t[0].toUpperCase()+t.slice(1)
}
// Prefer concise, corroborated reversals over a literal retelling.
function hooks(text){
 const s=text.toLowerCase()
 const hits=(...rx)=>rx.every(re=>re.test(s))
 const titles=[]
 if(/\b(?:didn't|did not|never|almost|nearly|would have|could have|what if|imagine if)\b/.test(s))return []
 // Only these known game items and locations can fill slots, never arbitrary speech.
 const item=['graphics card','gas analyzer','keycard','key','wallet','phone','quest item','ammo','armor','helmet','medkit','rifle','backpack'].find(x=>new RegExp('\\b'+x+'\\b').test(s))
 const place=['pocket','stash','backpack','inventory','car','hideout'].find(x=>x!==item&&new RegExp('\\b'+x+'\\b').test(s))
 const gear=['shotgun','rifle','pistol','sniper','smg','revolver','crossbow','bow','launcher'].find(x=>new RegExp('\\b'+x+'\\b').test(s))
 const ammo=['shells','ammo','ammunition','bullets','arrows','magazine','mag','rounds'].find(x=>s.includes('wrong '+x))
 if(gear&&ammo)titles.push('Right '+gear+', wrong '+ammo)
 if(item&&hits(/\bfound\b/,/bag is full|inventory is full|out of space|no room|backpack is full/))titles.push('Finally found the '+item+'. No room for it.')
 const pet=['cat','dog','puppy','kitten','parrot'].find(x=>new RegExp('\\b'+x+'\\b').test(s))
 if(pet&&hits(/keyboard/,/stepped|walked|sat |jumped|stood /)){
  const outcome=['grenade','flashbang','ultimate','smoke'].find(x=>s.includes(x))
  if(outcome&&/threw|launched|triggered|used/.test(s))titles.push('Who let the '+pet+' use a '+outcome+'?')
  titles.push('The '+pet+' takes over the keyboard')
 }
 if(hits(/mouse|controller|keyboard/,/died|disconnect|batteries ran out/,/lined up|about to shoot|mid.fight|in the middle of a fight/)){
  const device=s.match(/mouse|controller|keyboard/)[0]
  titles.push('Of course the '+device+(s.includes('disconnect')?' disconnects':' dies')+' right then')
 }
 if(hits(/heal|revive/,/threw|tossed/,/instead|accident/)){
  const throwable=['flashbang','grenade','smoke'].find(x=>s.includes(x))
  if(throwable)titles.push(s.includes('revive')?'That’s one way to revive a teammate':'Pretty sure a '+throwable+' doesn’t heal')
 }
 if(item&&place&&hits(/look(?:ing|ed)|search(?:ing|ed)|find/,/whole time|all along/)){
  titles.push('The '+item+' was in the '+place+' the whole time')
 }
 if(item&&item!=='backpack'&&hits(/\bsold\b/,/\bbackpack\b/,/still (in|inside)|forgot|left (it|the |my )/))titles.push('Sold the backpack. The '+item+' went with it.')
 if(hits(/\bshot (my|our|a) (own )?teammate\b/,/through (the |a )?door/))titles.push('Friendly fire through the door')
 if(hits(/\bdog\b/,/play dead/,/fell over|played dead/))titles.push('The dog took “play dead” seriously')
 if(hits(/phone alarm/,/gave away|gives away|revealed/,/hid(e|ing)|sneak/))titles.push('Stealth lasted until the phone alarm went off')
 const weapon=['frying pan','knife','shovel','axe','hammer'].find(x=>new RegExp('\\b'+x+'\\b').test(s))
 if(weapon&&hits(/out of (ammo|bullets)/,/\b(won|win)\b/,/actually did|we won|i won/))titles.push('Out of ammo, so the '+weapon+' wins the fight')
 if(hits(/forgot|left/,/ammo|bullets/,/stash|hideout/,/raid/))titles.push('Loaded into the raid. Left the ammo in the '+(s.includes('stash')?'stash':'hideout')+'.')
 if(hits(/grenade/,/bounced|bounces/,/back (at|to)|right back/))titles.push('The grenade came right back')
 return titles.filter(t=>t.length<=77)
}
export async function nameMoment({speech,visual,votes,recent,reason,call}){
 const clean=cleanSpeech(speech)
 const specific=hooks(clean).find(t=>acceptable(t)&&!repeat(t,recent))
 if(specific)return specific
 if(call&&nouns(clean).size>=2){
  const answer=await call('title',JSON.stringify({nearReaction:clean}))
  const choices=[answer?.caption,answer?.shorter].map(t=>grounded(t,clean,recent)).filter(Boolean)
  if(choices.length){
   const [first,second]=[...new Set(choices)].sort((a,b)=>shared(nouns(b),nouns(clean))-shared(nouns(a),nouns(clean)))
   const check=await call('verifyTitle',JSON.stringify({dialogue:clean,first,second:second||''}))
   if(check?.first===true)return first
   if(second&&check?.second===true)return second
  }
 }
 return ''
}

export function sceneCandidate(raw,evidence,speech,recent=[]){
 if(typeof raw!=='string'||/[:|]/.test(raw)||sensitive.test(raw))return ''
 const text=raw.trim().replace(/\s+/g,' ').toLowerCase()
 if(/\b(?:player|character|gamer|amused|surprised|confused|shocked|astonished|delighted|frustrated|angry|disappointed|thrilled|excited|nervous|worried|appears to|looks like|seems to)\b/.test(text))return ''
 if(/\b(?:sound\w*|heard|hear\w*|chirp\w*|crickets?|thunder\w*|laugh\w*|scream\w*|noise\w*|yell\w*|whisper\w*|shout\w*|music|songs?|alarm\w*|ringing|buzz\w*)\b/.test(text)&&words(text).some(w=>/^(?:sound|heard|hear|chirp|cricket|thunder|laugh|scream|noise|yell|whisper|shout|music|song|alarm|ringing|buzz)/.test(w)&&!words(speech).includes(w)))return ''
 if(/\b(?:rifle )?scope (?:hits?|shoots?|misses|fires?)\b|^(?:the )?(?:player|character|gamer)\b/.test(text))return ''
 const w=words(text)
 if(new Set(w).size<w.length*.75||/\b(straight face|couldn.t hold|went wild|crazy|epic|winter warfare|snowy survival|unbelievable|jaw.dropping|the action|run that back|what just happened|unexpected|hilarious|gaming|intense|gameplay|just happened|situation|the scene|the video|funny moment|caught on camera)\b/i.test(text))return ''
 // Paraphrasing a visual description is OK. Never copy a long spoken phrase.
 const v=grounded(text,evidence+' '+speech,recent,true)
 if(!v||nouns(v).size<2)return ''
 const context=nouns(speech+' '+evidence)
 if(shared(nouns(v),context)<Math.ceil(.72*nouns(v).size))return ''
 const line=words(speech).join(' ')
 if(line.includes(w.join(' ')))return ''
 for(let i=0;i+5<=w.length;i++)if(line.includes(w.slice(i,i+5).join(' ')))return ''
 return v
}

// Dialogue is the only source of title wording. Do not promote stage directions or scenery.
export function spokenTitle(raw,speech,recent=[]){
 if(typeof raw!=='string')return ''
 // Do not turn noisy game chatter into an accusation or a claim about audience engagement.
 if(/\b(?:hack(?:s|ed|ing|er|ers)?|cheat(?:s|ed|ing|er|ers)?|aimbots?|wallhacks?|sparking|goes viral|going viral|likes and shares|shares and likes|reposts?|retweets?|clips?|view counts?|audience|laughter erupts|erupts? in laughter)\b/i.test(raw))return ''
 let t=raw.replace(/[”"']?[, ]*\s*\}\s*\{.*$/,'').replace(/^(?:(?:title|punchline|paraphrase|reversal|beat|question|joke|caption)(?: one| two)?\s*:\s*)/i,'').trim()
 t=t.replace(/^["“'‘]+|["”'’]+$/g,'').replace(/[.!,]+$/,'').trim()
 t=t.replace(/^(?:the )?(?:player|speaker|streamer|gamer) (?=[a-z]+ed\b)/i,'')
 if(/[{}:;]|,.*[,]|^(?:the )?(?:player|speaker|streamer|gamer|character|narrator|group)\b|\b(?:snowy forest|rock cluster|snow-covered|scanning|scenery|scaffold|punchline|the dialogue|the conversation|the transcript|unexpected|revealed|suddenly|straight face|hilarious|unbelievable|speaks?|talks? about|discuss(?:es|ing)?|says? that|asks? if|tries to explain|funny moment)\b/i.test(t))return ''
 if(/\b(?:he|she|they) (?:is |are )?(?:asking|talking|describing|discussing)\b/i.test(t))return ''
 if(/\b(?:kill|died|won|dies|wins|victory|headshot|shot|lost|shoots|kills|death|stole)\b/i.test(t)&&/\b(?:might|could|would|almost|nearly|if only|imagine|what if)\b/i.test(speech))return ''
 if(!/\b(?:is|are|was|were|can|could|does|did|do|will|won't|had|has|have|why|how|who|when|what|where|gets?|got|gave|give|go|went|goes|let|put|made|make|take|took|keep|kept|left|lost|found|broke|sold|won|forgot|came|back|said|told|ran|hit|buy|bought|pay|paid|tried|thought|need|want|[a-z]{3,}(?:ed|ing|es|s))\b/i.test(t))return ''
 const lower=t.replace(/\b[A-Z][a-z]+\b/g,w=>w.toLowerCase())
 if(/\b(?:describes?|discusses?|mentions?|explains?|realizes? that|conversation|dialogue|a man|a person|a character)\b/i.test(lower))return ''
 if(/\b[A-Z][a-z]+\b/.test(t.slice(1))&&t.split(' ').slice(1).some(w=>/^[A-Z][a-z]/.test(w)&&!words(speech).includes(w.toLowerCase())))return ''
 return grounded(lower,speech,recent)
}


