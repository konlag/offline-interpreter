// Every decision uses only fresh, not-yet-assigned audio. A credible
// contradictory hypothesis closes the old decoder immediately, even if we
// still need more speech to decide which new decoder should be opened.
import {joinPcm} from './audio.js';

export class LanguageWindow {
 constructor({classify,accept,finish,unknown,minSamples=24000,maxSamples=48000}){
  Object.assign(this,{classify,accept,finish,unknown,minSamples,maxSamples});
  this.chunks=[];this.samples=0;this.lang=null;this.pendingCandidate=null;this.lastCheckedSamples=0;this.contested=false;
 }
 async push(pcm,final=false){
  if(pcm?.length){this.chunks.push(pcm);this.samples+=pcm.length;}
  if(!this.samples){if(final)await this.close('turn-end');return;}
  if(!final&&this.samples<this.minSamples)return;
  const audio=joinPcm(this.chunks),detected=this.classify(audio);
  const short=this.samples<this.minSamples;
  const same=detected.lang&&detected.lang===this.lang;
  const contrary=detected.lang&&this.lang&&detected.lang!==this.lang;
  const rawContrary=detected.candidate&&this.lang&&detected.candidate!==this.lang;
  const repeated=detected.lang&&detected.lang===this.pendingCandidate&&this.samples>this.lastCheckedSamples;
  this.pendingCandidate=detected.lang;this.lastCheckedSamples=this.samples;
  if(contrary){
   this.contested=true;
   // Never keep feeding the earlier recognizer after detecting a plausible
   // other language. Its already-decoded audio is finalized separately.
   await this.close(detected.confidence>=.55?'language-switch':'language-candidate');
  }
  const confident=detected.lang&&(detected.confidence>=.55||(same&&detected.confidence>=.45)||(this.contested&&repeated&&detected.confidence>=.45));
  if(!final&&!confident&&detected.speech!==false&&this.samples<this.maxSamples)return;
  const initialWeak=!this.contested&&!this.lang&&detected.lang&&detected.confidence>=.45;
  this.chunks=[];this.samples=0;this.pendingCandidate=null;this.lastCheckedSamples=0;this.contested=false;
  if(detected.speech===false){
   if(short&&this.lang)await this.accept(this.lang,audio);
   else await this.close('silence');
  }else if(confident||initialWeak){
   if(this.lang&&this.lang!==detected.lang)await this.close('language-switch');
   // Set the logical owner only after actual acceptance succeeds.
   await this.accept(detected.lang,audio);
   this.lang=detected.lang;
  }else if(short&&this.lang&&!detected.lang&&!rawContrary){
   // Only a short, noncontradictory tail may belong to the active turn.
   await this.accept(this.lang,audio);
  }else{
   await this.close('uncertain');
   await this.unknown(audio,detected.confidence);
  }
  if(final)await this.close('turn-end');
 }
 async close(reason='turn-end'){
  const lang=this.lang;
  // Clear the routing owner before the async finalization. A failed
  // finalization must never resurrect the old language.
  this.lang=null;
  if(lang)await this.finish(reason);
 }
}
