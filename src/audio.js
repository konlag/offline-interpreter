// Audio processing stays on the device. Initial segmentation is energy-based;
// endpointing thresholds will need real-device testing in noisy rooms.
export function resample(samples,rate){if(rate===16000)return samples;const out=new Float32Array(Math.floor(samples.length*16000/rate));for(let i=0;i<out.length;i++){const j=i*rate/16000,k=Math.floor(j);out[i]=samples[k]+(samples[Math.min(k+1,samples.length-1)]-samples[k])*(j-k);}return out;}
export class Microphone{
 async start(onUtterance,onError){
 const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,noiseSuppression:true,echoCancellation:true,autoGainControl:true}});
 try{this.stream=stream;this.ctx=new AudioContext();await this.ctx.resume();this.source=this.ctx.createMediaStreamSource(stream);this.processor=this.ctx.createScriptProcessor(4096,1,1);this.sink=this.ctx.createGain();this.sink.gain.value=0;
 let chunks=[],pre=[],silence=0,total=0,active=false;
 const flush=()=>{if(active&&total>=.65){const n=chunks.reduce((s,c)=>s+c.length,0),pcm=new Float32Array(n);let pos=0;for(const c of chunks){pcm.set(c,pos);pos+=c.length;}onUtterance(resample(pcm,this.ctx.sampleRate));}chunks=[];pre=[];silence=0;total=0;active=false;};
 this.flush=flush;this.processor.onaudioprocess=e=>{try{const c=e.inputBuffer.getChannelData(0).slice(),dt=c.length/this.ctx.sampleRate;let power=0;for(const s of c)power+=s*s;const voiced=Math.sqrt(power/c.length)>0.015;
 if(!active){pre.push(c);if(pre.length>3)pre.shift();if(voiced){active=true;chunks=[...pre];total=chunks.length*dt;pre=[];}}else{chunks.push(c);total+=dt;silence=voiced?0:silence+dt;if(silence>=.7||total>=15)flush();}
 }catch(err){onError(err);}};
 this.source.connect(this.processor);this.processor.connect(this.sink);this.sink.connect(this.ctx.destination);
 }catch(e){stream.getTracks().forEach(t=>t.stop());await this.ctx?.close();throw e;}
 }
 async stop(){if(!this.stream)return;this.flush?.();this.processor?.disconnect();this.source?.disconnect();this.sink?.disconnect();this.stream.getTracks().forEach(t=>t.stop());await this.ctx?.close();this.stream=null;}
}
