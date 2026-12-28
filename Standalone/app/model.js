import {AudioClassifier,FilesetResolver} from './vendor/audio_bundle.js'
export async function loadModel(){
 const files=await FilesetResolver.forAudioTasks(new URL('vendor/wasm',location.href).href)
 const model=await AudioClassifier.createFromModelPath(files,new URL('vendor/yamnet.tflite',location.href).href)
 return pcm=>{
  const results=model.classify(pcm,16000)[0].classifications[0].categories
  const best=results.sort((a,b)=>b.score-a.score).find(c=>/^(shout|bellow|whoop|yell|screaming|laughter|giggle|snicker|belly laugh|chuckle|cheering|applause)/i.test(c.categoryName))
  return {ai:best?.score||0,label:best?.categoryName||'Quiet'}
 }
}


