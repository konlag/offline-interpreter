import {voices} from './voice-catalog.js';
import {localCache} from './cache.js';
import {EngineRPC} from './rpc.js';
import {PlaybackQueue} from './playback-queue.js';

const hex=bytes=>Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
export async function installVoice(lang,onProgress=()=>{}){
 const voice=voices[lang];if(!voice)throw Error('Unsupported voice');
 for(const file of voice.files){
  if(await localCache.match(file.url))continue;
  onProgress(file.url.split('/').pop());
  const response=await fetch(file.url);
  if(!response.ok)throw Error('Voice download failed: '+response.status);
  const blob=await response.blob();
  if(hex(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))!==file.sha)throw Error('Voice checksum mismatch');
  await localCache.put(file.url,new Response(blob));
 }
}
export async function voiceInstalled(lang){
 const voice=voices[lang];if(!voice)return false;
 for(const file of voice.files)if(!await localCache.match(file.url))return false;
 return true;
}
const worker=name=>new Worker(new URL('vendor/sherpa/'+name,document.baseURI));
export class LocalTts {
 constructor(){this.phon=new EngineRPC(()=>worker('phonemize.worker.js'));this.engine=new EngineRPC(()=>worker('tts.worker.js'));this.lang=null;this.generation=0;this.idle=null;this.cache=new Map();}
 reset(){this.generation++;clearTimeout(this.idle);this.lang=null;this.engine.reset();this.phon.reset();this.cache.clear();}
 release(){clearTimeout(this.idle);this.lang=null;this.engine.reset();}
 async synthesize(lang,text){
  const v=voices[lang];if(!v)throw Error('Unsupported voice');
  const g=this.generation,key=lang+'\0'+text,previous=this.cache.get(key);
  if(previous){this.cache.delete(key);this.cache.set(key,previous);return previous;}
  clearTimeout(this.idle);
  try{
   if(!await voiceInstalled(lang))throw Error('Voice not installed: '+lang);
   if(g!==this.generation)throw Error('Speech cancelled');
   // Phonemize before loading the acoustic model, and decode one voice only.
   const phonemes=await this.phon.call('phonemize',{text,voice:v.phonemeVoice});
   if(g!==this.generation)throw Error('Speech cancelled');
   if(this.lang!==lang||!this.engine.worker){
    this.release();
    const data=[];
    for(const file of v.files){
     const response=await localCache.match(file.url);
     if(!response)throw Error('Voice not installed: '+lang);
     data.push(await response.arrayBuffer());
    }
    if(g!==this.generation)throw Error('Speech cancelled');
    await this.engine.call('load',{model:data[0],tokens:data[1]},data,120000);
    if(g!==this.generation)throw Error('Speech cancelled');
    this.lang=lang;
   }
   const result=await this.engine.call('generate',{text,phonemes},[],120000);
   if(g!==this.generation)throw Error('Speech cancelled');
   // Short LRU replay cache avoids repeated inference without retaining long histories.
   if(result.samples.byteLength<=4*1024*1024){
    this.cache.set(key,result);
    while(this.cache.size>6||[...this.cache.values()].reduce((s,x)=>s+x.samples.byteLength,0)>8*1024*1024)this.cache.delete(this.cache.keys().next().value);
   }
   return result;
  }catch(error){if(g===this.generation)this.release();throw error;}
  finally{if(g===this.generation)this.idle=setTimeout(()=>this.release(),10000);}
 }
}
export class AudioPlayback {
 constructor(onPlaying=()=>{}){this.onPlaying=onPlaying;this.source=null;this.context=null;}
 async unlock(){
  if(!this.context||this.context.state==='closed')this.context=new AudioContext();
  if(this.context.state!=='running')await this.context.resume();
 }
 stop(){try{this.source?.stop();}catch{}}
 async play({samples,sampleRate}){
  if(!this.context||this.context.state!=='running')throw Error('Audio is locked. Tap the speaker again.');
  if(!samples?.length||!sampleRate)throw Error('Empty audio');
  const ctx=this.context,buffer=ctx.createBuffer(1,samples.length,sampleRate);
  buffer.copyToChannel(samples,0);
  await new Promise((resolve,reject)=>{
   const source=ctx.createBufferSource();this.source=source;source.buffer=buffer;source.connect(ctx.destination);
   let done=false;
   const finish=(error)=>{if(done)return;done=true;if(this.source===source){this.source=null;this.onPlaying(false);}source.disconnect();error?reject(error):resolve();};
   source.onended=()=>finish();
   try{this.onPlaying(true);source.start();}catch(e){finish(e);}
  });
 }
}
export function createSpeechPlayer({onPlaying,onError}={}){
 const tts=new LocalTts(),audio=new AudioPlayback(onPlaying);
 const queue=new PlaybackQueue({synthesize:(lang,text)=>tts.synthesize(lang,text),play:a=>audio.play(a),interrupt:()=>audio.stop(),reset:()=>tts.reset(),onError});
 return {unlock:()=>audio.unlock(),speak:(lang,text,auto=false)=>queue.enqueue(lang,text,auto),setAuto:enabled=>queue.setAuto(enabled),clear:()=>queue.clear()};
}
