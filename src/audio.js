// Audio stays on the device. A bounded energy segmenter forwards chunks
// while a speaker is talking, and emits a complete utterance after a pause.
export function resample(samples,rate){if(rate===16000)return samples;const out=new Float32Array(Math.floor(samples.length*16000/rate));for(let i=0;i<out.length;i++){const j=i*rate/16000,k=Math.floor(j);out[i]=samples[k]+(samples[Math.min(k+1,samples.length-1)]-samples[k])*(j-k);}return out;}
export function joinPcm(chunks){const n=chunks.reduce((s,c)=>s+c.length,0),pcm=new Float32Array(n);let pos=0;for(const c of chunks){pcm.set(c,pos);pos+=c.length;}return pcm;}
export class Segmenter {
 constructor(rate,onChunk,onEnd,{threshold=.015,pause=.7,chunkSeconds=.4,maxSeconds=15}={}){
  Object.assign(this,{rate,onChunk,onEnd,threshold,pause,chunkSeconds,maxSeconds});this.serial=0;this.discard();
 }
 discard(){this.chunks=[];this.pre=[];this.silence=0;this.total=0;this.sent=0;this.active=false;this.id=null;}
 emit(){if(this.sent===this.chunks.length)return;const data=resample(joinPcm(this.chunks.slice(this.sent)),this.rate);this.sent=this.chunks.length;if(data.length)this.onChunk(data,this.id);}
 push(c){
  const dt=c.length/this.rate;let power=0;for(const s of c)power+=s*s;const voiced=Math.sqrt(power/c.length)>this.threshold;
  if(!this.active){this.pre.push(c);if(this.pre.length>3)this.pre.shift();if(voiced){this.active=true;this.id=++this.serial;this.chunks=[...this.pre];this.total=this.chunks.reduce((sum,v)=>sum+v.length,0)/this.rate;this.pre=[];}}
  else{this.chunks.push(c);this.total+=dt;this.silence=voiced?0:this.silence+dt;}
  if(!this.active)return;
  const seconds=this.chunks.slice(this.sent).reduce((s,v)=>s+v.length,0)/this.rate;
  if(seconds>=this.chunkSeconds)this.emit();
  if(this.silence>=this.pause||this.total>=this.maxSeconds)this.finish();
 }
 finish(){if(this.active){this.emit();this.onEnd(resample(joinPcm(this.chunks),this.rate),this.id);}this.discard();}
}
export class Microphone{
 async start(onUtterance,onError,onChunk=()=>{}){
  const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,noiseSuppression:true,echoCancellation:true,autoGainControl:true}});
  try{
   this.stream=stream;this.ctx=new AudioContext();await this.ctx.resume();this.source=this.ctx.createMediaStreamSource(stream);this.processor=this.ctx.createScriptProcessor(4096,1,1);this.sink=this.ctx.createGain();this.sink.gain.value=0;
   this.segmenter=new Segmenter(this.ctx.sampleRate,onChunk,onUtterance);
   this.processor.onaudioprocess=e=>{try{if(this.exportPaused||this.playback||performance.now()<(this.resumeAfter||0))return;this.segmenter.push(e.inputBuffer.getChannelData(0).slice());}catch(err){onError(err);}};
   this.source.connect(this.processor);this.processor.connect(this.sink);this.sink.connect(this.ctx.destination);
  }catch(e){stream.getTracks().forEach(t=>t.stop());await this.ctx?.close();this.stream=null;throw e;}
 }
 setPlayback(active){
  this.playback=active;
  if(active)this.segmenter?.finish();
  else{this.segmenter?.discard();this.resumeAfter=performance.now()+250;}
 }
 pauseForExport(active){this.exportPaused=active;if(active)this.segmenter?.finish();}
 discard(){this.segmenter?.discard();}
 async stop(finalize=true){if(!this.stream)return;if(finalize)this.segmenter?.finish();else this.discard();this.processor?.disconnect();this.source?.disconnect();this.sink?.disconnect();this.stream.getTracks().forEach(t=>t.stop());await this.ctx?.close();this.stream=null;}
}
