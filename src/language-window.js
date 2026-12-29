// A language belongs to one provisional phrase, not the microphone or an
// entire energy segment. Fresh windows can revise the still-open phrase.
// Finished phrases are immutable and the next audio is classified afresh.
import {joinPcm} from './audio.js';
const strong=d=>d.lang&&(d.strong??d.confidence>=.55);
const usable=d=>d.lang&&(d.usable??d.confidence>=.45);

export class LanguageWindow {
 constructor({classify,accept,finish,discard,unknown,confirm,minSamples=24000,maxSamples=48000}){
  Object.assign(this,{classify,accept,finish,discard,unknown,confirm,minSamples,maxSamples});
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
   // Sound that still favors the open phrase belongs to it, even when a third
   // language scored highest. Closing here used to lose half a sentence.
   const continues=this.lang&&!detected.lang&&detected.speech!==false&&detected.leaning===this.lang;
   // The pair was compared and nothing was found for either language.
   const neutral=detected.leaning===null;
   const repeated=detected.lang&&detected.lang===this.pendingCandidate&&this.samples>this.lastCheckedSamples;
   this.pendingCandidate=detected.lang;this.lastCheckedSamples=this.samples;
   const confident=strong(detected)||detected.decisive||(same&&usable(detected))||(contrary&&repeated&&usable(detected)&&detected.confidence>=.30);
   // Wait for additional evidence, without feeding this audio into the
   // previous decoder or sending a provisional translation.
   // A 3s raw window might contain far less actual speech. Give an
   // unassigned phrase extra room instead of repeatedly losing its onset.
   const limit=!this.lang&&Number.isFinite(detected.speechSamples)&&detected.speechSamples<32000
    ?Math.max(this.maxSamples,80000):this.maxSamples;
   if(!final&&!confident&&!continues&&detected.speech!==false&&this.samples<limit)return;
   const initialWeak=!this.lang&&usable(detected);
   this.resetPending();
   let next=null;
   if(detected.speech===false){
    if(short&&this.lang)next=await this.acceptAudio(this.lang,audio);
    else await this.close('silence');
   }else if(confident||initialWeak){
    let toDecode=audio;
    if(this.lang&&this.lang!==detected.lang){
     const prior=joinPcm(this.active);
     const whole=joinPcm([prior,audio]);
     // A confident whole-phrase correction replaces the provisional text.
     // If the earlier audio still has a different language, it was a
     // genuine switch between spoken fragments, so preserve that text.
     const revised=this.discard&&this.classify(whole);
     // Earlier audio that favors its own language when heard alone is a real
     // utterance, not a draft to overwrite just because the new language
     // dominates the concatenation. Protect it before revising: otherwise a
     // short Spanish sentence is decoded again as part of a Russian reply.
     const previous=revised?.lang===detected.lang&&strong(revised)?this.classify(prior):null;
     const previousSupported=!!previous&&(previous.leaning===this.lang||(previous.lang===this.lang&&strong(previous)))
      &&(previous.speechSamples??prior.length)>=8000;
     if(revised?.lang===detected.lang&&strong(revised)&&!previousSupported){
      const old=this.lang;
      this.resetOwner();
      await this.discard(old,detected.lang);
      toDecode=whole;
     }else await this.close('language-switch');
    }
    next=await this.acceptAudio(detected.lang,toDecode,detected);
   }else if(this.lang&&!detected.lang&&(continues||(short&&(!rawContrary||neutral))||(neutral&&await this.confirm?.(this.lang,audio)))){
    // More of a known phrase: it favors the same language, or it is a short
    // tail that says nothing against it. A whole window without evidence may
    // as well be other people talking, so there the text has to confirm it.
    next=await this.acceptAudio(this.lang,audio);
   }else{
    await this.close('uncertain');
    await this.unknown(audio,detected.confidence,detected);
   }
   // TinyASR committed a sentence within this energy segment. Its remaining
   // audio may contain the next phrase; own no language until reclassified.
   if(next?.length){this.chunks=[next];this.samples=next.length;}
  }
  if(final)await this.close('turn-end');
 }
 async acceptAudio(lang,audio,detected=null){
  const result=await this.accept(lang,audio,detected);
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
