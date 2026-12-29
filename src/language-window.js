// A language belongs to one provisional phrase, not the microphone or an
// entire energy segment. Fresh windows can revise the still-open phrase.
// Finished phrases are immutable and the next audio is classified afresh.
import {joinPcm} from './audio.js';

export class LanguageWindow {
 constructor({classify,accept,finish,discard,unknown,minSamples=24000,maxSamples=48000}){
  Object.assign(this,{classify,accept,finish,discard,unknown,minSamples,maxSamples});
  this.chunks=[];this.samples=0;this.lang=null;this.active=[];this.pendingCandidate=null;this.lastCheckedSamples=0;
 }
 resetPending(){this.chunks=[];this.samples=0;this.pendingCandidate=null;this.lastCheckedSamples=0;}
 resetOwner(){this.lang=null;this.active=[];}
 async push(pcm,final=false){
  if(pcm?.length){this.chunks.push(pcm);this.samples+=pcm.length;}
  while(this.samples&&(final||this.samples>=this.minSamples)){
   const audio=joinPcm(this.chunks),detected=this.classify(audio);
   const short=this.samples<this.minSamples;
   const same=detected.lang&&detected.lang===this.lang;
   const contrary=detected.lang&&this.lang&&detected.lang!==this.lang;
   const rawContrary=detected.candidate&&this.lang&&detected.candidate!==this.lang;
   const repeated=detected.lang&&detected.lang===this.pendingCandidate&&this.samples>this.lastCheckedSamples;
   this.pendingCandidate=detected.lang;this.lastCheckedSamples=this.samples;
   const confident=detected.lang&&(detected.confidence>=.55||(same&&detected.confidence>=.45)||(contrary&&repeated&&detected.confidence>=.45));
   // Wait for additional evidence, without feeding this audio into the
   // previous decoder or sending a provisional translation.
   if(!final&&!confident&&detected.speech!==false&&this.samples<this.maxSamples)return;
   const initialWeak=!this.lang&&detected.lang&&detected.confidence>=.45;
   this.resetPending();
   let next=null;
   if(detected.speech===false){
    if(short&&this.lang)next=await this.acceptAudio(this.lang,audio);
    else await this.close('silence');
   }else if(confident||initialWeak){
    let toDecode=audio;
    if(this.lang&&this.lang!==detected.lang){
     const whole=joinPcm([...this.active,audio]);
     // A confident whole-phrase correction replaces the provisional text.
     // If the earlier audio still has a different language, it was a
     // genuine switch between spoken fragments, so preserve that text.
     const revised=this.discard&&this.classify(whole);
     if(revised?.lang===detected.lang&&revised.confidence>=.55){
      const old=this.lang;
      this.resetOwner();
      await this.discard(old,detected.lang);
      toDecode=whole;
     }else await this.close('language-switch');
    }
    next=await this.acceptAudio(detected.lang,toDecode);
   }else if(short&&this.lang&&!detected.lang&&!rawContrary){
    // Uncertain, noncontradictory short tail of a known phrase.
    next=await this.acceptAudio(this.lang,audio);
   }else{
    await this.close('uncertain');
    await this.unknown(audio,detected.confidence);
   }
   // TinyASR committed a sentence within this energy segment. Its remaining
   // audio may contain the next phrase; own no language until reclassified.
   if(next?.length){this.chunks=[next];this.samples=next.length;}
  }
  if(final)await this.close('turn-end');
 }
 async acceptAudio(lang,audio){
  const result=await this.accept(lang,audio);
  if(result?.closed){this.resetOwner();return result.remainder;}
  this.lang=lang;this.active.push(audio);
  return null;
 }
 async close(reason='turn-end'){
  const lang=this.lang;
  this.resetOwner();
  if(lang)await this.finish(reason);
 }
}
