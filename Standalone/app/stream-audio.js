// AudioContext supplies 16 kHz mono PCM. Keep the output silent.
class StreamAudio extends AudioWorkletProcessor {
 constructor(){super();this.buffer=new Float32Array(1600);this.offset=0}
 process(inputs){
  const mono=inputs[0]?.[0]
  if(mono)for(const x of mono){
   this.buffer[this.offset++]=x
   if(this.offset===this.buffer.length){
    this.port.postMessage(this.buffer)
    this.offset=0
   }
  }
  return true
 }
}
registerProcessor('stream-audio',StreamAudio)

