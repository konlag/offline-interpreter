// A new language decision is made from *unassigned* recent audio, never the
// whole conversation / an already decoded utterance. Each completed window is
// delivered once, so changing languages cannot rewrite an earlier speaker.
import {joinPcm} from './audio.js';

export class LanguageWindow {
 constructor({classify,accept,finish,unknown,minSamples=24000,maxSamples=48000}){
  Object.assign(this,{classify,accept,finish,unknown,minSamples,maxSamples});
  this.chunks=[];this.samples=0;this.lang=null;
 }
 async push(pcm,final=false){
  if(pcm?.length){this.chunks.push(pcm);this.samples+=pcm.length;}
  if(!this.samples){if(final)await this.close();return;}
  if(!final&&this.samples<this.minSamples)return;
  const audio=joinPcm(this.chunks),detected=this.classify(audio);
  const short=this.samples<this.minSamples;
  // A trailing short fragment can belong to the preceding speaker, but no
  // full undecided window inherits the old language just because it was active.
  const same=detected.lang&&detected.lang===this.lang;
  const confident=detected.lang&&detected.confidence>=(same?.45:.55);
  if(!final&&!confident&&detected.speech!==false&&this.samples<this.maxSamples)return;
  this.chunks=[];this.samples=0;
  if(detected.speech===false){
   if(short&&this.lang)await this.accept(this.lang,audio);
   else await this.close();
  }else if(confident||(!this.lang&&detected.lang&&detected.confidence>=.45)){
   if(this.lang&&this.lang!==detected.lang)await this.close();
   this.lang=detected.lang;
   await this.accept(this.lang,audio);
  }else if(short&&this.lang&&!detected.lang){
   await this.accept(this.lang,audio);
  }else{
   await this.close();
   await this.unknown(audio,detected.confidence);
  }
  if(final)await this.close();
 }
 async close(){
  if(this.lang){await this.finish();this.lang=null;}
 }
}
