// Independent of the UI, audio engine, and microphone. FIFO playback with
// generation guards prevents stale synthesis from speaking after clear.
export class PlaybackQueue {
 constructor({synthesize,play,interrupt=()=>{},reset=()=>{},onError=()=>{}}){
  Object.assign(this,{synthesize,play,interrupt,reset,onError});this.queue=Promise.resolve();this.generation=0;this.autoGeneration=0;this.auto=false;this.active=null;
 }
 setAuto(enabled){
  this.auto=!!enabled;this.autoGeneration++;
  if(!this.auto&&this.active?.auto)this.interrupt();
 }
 clear(){
  this.generation++;this.autoGeneration++;this.active=null;this.interrupt();this.reset();this.queue=Promise.resolve();
 }
 enqueue(lang,text,automatic=false){
  if(typeof text!=='string'||!text.trim()||(automatic&&!this.auto))return Promise.resolve(false);
  const g=this.generation,a=this.autoGeneration;
  const valid=()=>g===this.generation&&(!automatic||(this.auto&&a===this.autoGeneration));
  const job={auto:automatic};
  const work=this.queue.then(async()=>{
   if(!valid())return false;
   this.active=job;
   try{
    const audio=await this.synthesize(lang,text);
    if(!valid())return false;
    await this.play(audio);
    return valid();
   }catch(e){if(valid())this.onError(e);return false;}
   finally{if(this.active===job)this.active=null;}
  });
  this.queue=work.catch(()=>false);return work;
 }
}
