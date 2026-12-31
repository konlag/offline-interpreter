import {withDeadline,closeAudioContext} from './lifecycle.js';
export class AudioPlayback {
 constructor(onPlaying=()=>{}){this.onPlaying=onPlaying;this.source=null;this.context=null;this.revision=0;this.finish=null;}
 async unlock(){
  if(!this.context||this.context.state==='closed')this.context=new AudioContext();
  const ctx=this.context;
  if(ctx.state!=='running')await withDeadline(ctx.resume(),8000,'Audio is locked. Tap the speaker again.');
  if(ctx!==this.context||ctx.state!=='running')throw Error('Audio is not running');
 }
 stop(){
  this.revision++;
  const source=this.source;
  try{source?.stop();}catch{}
  this.finish?.(); // onended may never fire on a backgrounded/suspended context.
 }
 close(){this.stop();const ctx=this.context;this.context=null;closeAudioContext(ctx);}
 async play({samples,sampleRate}){
  const revision=this.revision;
  await this.unlock();
  if(revision!==this.revision)return;
  if(!samples?.length||!sampleRate)throw Error('Empty audio');
  const ctx=this.context,buffer=ctx.createBuffer(1,samples.length,sampleRate);
  buffer.copyToChannel(samples,0);
  await new Promise((resolve,reject)=>{
   const source=ctx.createBufferSource();this.source=source;source.buffer=buffer;source.connect(ctx.destination);
   let done=false;
   const finish=(error)=>{if(done)return;done=true;if(this.source===source){this.source=null;this.finish=null;this.onPlaying(false);}try{source.disconnect();}catch{}error?reject(error):resolve();};
   this.finish=finish;source.onended=()=>finish();
   try{this.onPlaying(true);source.start();}catch(e){finish(e);}
  });
 }
}
