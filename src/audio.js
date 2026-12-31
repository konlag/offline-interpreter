import {withDeadline,closeAudioContext} from './lifecycle.js';
// Audio stays on the device. A bounded energy segmenter forwards chunks
// while a speaker is talking, and emits a complete utterance after a pause.
// Windowed-sinc low-pass before downsampling, matching the TinyLID
// front-end's anti-aliasing principle. A linear/point sampler aliases
// frequencies above 8 kHz into speech (48k -> 16k was simple decimation).
const filterCache=new Map();
function gcd(a,b){while(b){const r=a%b;a=b;b=r;}return a;}
function resampleFilter(rate){
 if(filterCache.has(rate))return filterCache.get(rate);
 const d=gcd(rate,16000),up=16000/d,down=rate/d,cutoff=Math.min(1,16000/rate);
 const half=Math.ceil(16/cutoff),taps=2*half,phases=Math.min(up,4096);
 const weights=new Float32Array(phases*taps);
 for(let ph=0;ph<phases;ph++){
  let sum=0;
  for(let j=0;j<taps;j++){
   const dist=j-half+1-ph/phases,x=dist*cutoff;
   const v=(Math.abs(x)<1e-9?1:Math.sin(Math.PI*x)/(Math.PI*x))*(.5+.5*Math.cos(Math.PI*dist/half));
   weights[ph*taps+j]=v;sum+=v;
  }
  for(let j=0;j<taps;j++)weights[ph*taps+j]/=sum;
 }
 const f={up,down,half,taps,phases,weights};filterCache.set(rate,f);return f;
}
export function resample(samples,rate){
 if(rate===16000||!samples.length)return samples;
 if(!Number.isInteger(rate)||rate<1000||rate>768000)throw Error('Invalid microphone sample rate');
 const {up,down,half,taps,phases,weights}=resampleFilter(rate);
 const out=new Float32Array(Math.floor(samples.length*up/down));
 for(let i=0;i<out.length;i++){
  const pos=i*down,center=Math.floor(pos/up),phase=Math.floor((pos%up)*phases/up),offset=phase*taps;
  let value=0;
  for(let j=0;j<taps;j++){const k=Math.max(0,Math.min(samples.length-1,center-half+1+j));value+=samples[k]*weights[offset+j];}
  out[i]=Math.max(-1,Math.min(1,value));
 }
 return out;
}
export function joinPcm(chunks){const n=chunks.reduce((s,c)=>s+c.length,0),pcm=new Float32Array(n);let pos=0;for(const c of chunks){pcm.set(c,pos);pos+=c.length;}return pcm;}
export class Segmenter {
 constructor(rate,onChunk,onEnd,{threshold=.008,pause=.7,chunkSeconds=.4,maxSeconds=15,preSeconds=.55}={}){
  Object.assign(this,{rate,onChunk,onEnd,threshold,pause,chunkSeconds,maxSeconds,preSeconds});this.serial=0;this.discard();
 }
 discard(){this.chunks=[];this.pre=[];this.preSamples=0;this.silence=0;this.total=0;this.sent=0;this.active=false;this.id=null;}
 emit(){if(this.sent===this.chunks.length)return;const data=resample(joinPcm(this.chunks.slice(this.sent)),this.rate);this.sent=this.chunks.length;if(data.length)this.onChunk(data,this.id);}
 push(c){
  const dt=c.length/this.rate;let power=0;for(const s of c)power+=s*s;const voiced=Math.sqrt(power/c.length)>this.threshold;
  if(!this.active){this.pre.push(c);this.preSamples+=c.length;while(this.pre.length>1&&this.preSamples-this.pre[0].length>=this.preSeconds*this.rate)this.preSamples-=this.pre.shift().length;if(voiced){this.active=true;this.id=++this.serial;this.chunks=[...this.pre];this.total=this.chunks.reduce((sum,v)=>sum+v.length,0)/this.rate;this.pre=[];this.preSamples=0;}}
  else{this.chunks.push(c);this.total+=dt;this.silence=voiced?0:this.silence+dt;}
  if(!this.active)return;
  const seconds=this.chunks.slice(this.sent).reduce((s,v)=>s+v.length,0)/this.rate;
  if(seconds>=this.chunkSeconds)this.emit();
  if(this.silence>=this.pause||this.total>=this.maxSeconds)this.finish();
 }
 finish(){if(this.active){this.emit();this.onEnd(resample(joinPcm(this.chunks),this.rate),this.id);}this.discard();}
}
export class Microphone{
 constructor(){this.revision=0;}
 async start(onUtterance,onError,onChunk=()=>{}){
  this.stop(false);
  const revision=this.revision;
  const current=()=>revision===this.revision;
  let stream,ctx;
  try{
   const request=navigator.mediaDevices.getUserMedia({audio:{channelCount:1,noiseSuppression:true,echoCancellation:true,autoGainControl:true}}).then(value=>{if(!current())value.getTracks().forEach(t=>t.stop());return value;});
   stream=await withDeadline(request,30000,'Microphone permission or capture timed out');
   if(!current())return false;
   this.stream=stream;ctx=this.ctx=new AudioContext();
   await withDeadline(ctx.resume(),8000,'Microphone audio context did not start');
   if(!current())return false;
   if(ctx.state!=='running')throw Error('Microphone audio context is not running');
   this.source=ctx.createMediaStreamSource(stream);this.processor=ctx.createScriptProcessor(4096,1,1);this.sink=ctx.createGain();this.sink.gain.value=0;
   this.segmenter=new Segmenter(ctx.sampleRate,onChunk,onUtterance);
   let lastFrame=performance.now(),mutedSince=null;
   this.processor.onaudioprocess=e=>{if(!current())return;lastFrame=performance.now();try{if(this.exportPaused||this.playback||performance.now()<(this.resumeAfter||0))return;this.segmenter.push(e.inputBuffer.getChannelData(0).slice());}catch(err){onError(err);}};
   for(const track of stream.getTracks())track.addEventListener?.('ended',()=>{if(current())onError(Error('Microphone stream ended'));},{once:true});
   if(stream.getTracks().some(t=>t.readyState==='ended'))throw Error('Microphone stream ended');
   this.source.connect(this.processor);this.processor.connect(this.sink);this.sink.connect(ctx.destination);
   this.watchdog=setInterval(()=>{
    if(!current())return;
    const now=performance.now(),muted=stream.getTracks().some(t=>t.muted);
    mutedSince=muted?(mutedSince??now):null;
    if(now-lastFrame>8000||(mutedSince!==null&&now-mutedSince>8000)){
     clearInterval(this.watchdog);onError(Error('Microphone stopped receiving audio'));
    }
   },2000);
   return true;
  }catch(e){
   if(!current())return false;
   this.stop(false);throw e;
  }
 }
 setPlayback(active){
  this.playback=active;
  if(active)this.segmenter?.finish();
  else{this.segmenter?.discard();this.resumeAfter=performance.now()+250;}
 }
 pauseForExport(active){this.exportPaused=active;if(active)this.segmenter?.finish();}
 discard(){this.segmenter?.discard();}
 stop(finalize=true){
  // Release hardware and invalidate outstanding getUserMedia/resume calls now,
  // not after AudioContext.close(), which can hang while the document is hidden.
  this.revision++;clearInterval(this.watchdog);this.watchdog=null;
  const {stream,ctx,processor,source,sink,segmenter}=this;
  this.stream=this.ctx=this.processor=this.source=this.sink=this.segmenter=null;
  if(processor)processor.onaudioprocess=null;
  try{if(finalize)segmenter?.finish();else segmenter?.discard();}
  finally{
   for(const node of [processor,source,sink])try{node?.disconnect();}catch{}
   for(const track of stream?.getTracks()||[])try{track.stop();}catch{}
   closeAudioContext(ctx);
  }
 }
}
