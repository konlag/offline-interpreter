// GPL-3.0: TinyASR C/WASM API, upstream pinned in catalog.js.
import models from './models.json';
import {translationFiles,modelUrl} from './offline-assets.js';
import {localCache,modelBytes} from './cache.js';
import {asrBase,asrFiles,asrModel} from './catalog.js';
import {joinPcm} from './audio.js';
import {emptyTranscript,applyAsrEvents,transcriptText} from './live.js';
import {LanguageWindow} from './language-window.js';
import {decideLanguage,shouldVerifyUnknown} from './language-id.js';
import {bloomHas,assessText,lexicalChoice} from './lexicon.js';
let x,lid,vad,lidNames=[],loaded={};
const lexicons=new Map();
async function lexicon(lang){
 if(!lexicons.has(lang))lexicons.set(lang,(async()=>{const r=await fetch(new URL('../vendor/lexicon/'+lang+'.bin',self.location.href));if(!r.ok)throw Error('Local language verification data missing: '+lang);const b=new Uint8Array(await r.arrayBuffer());if(!b.length)throw Error('Empty local lexical data');return b;})());
 try{return await lexicons.get(lang);}catch(e){lexicons.delete(lang);throw e;}
}
const report=(message)=>postMessage({type:'progress',message});
const str=p=>{const a=new Uint8Array(x.memory.buffer);let e=p;while(a[e])e++;return new TextDecoder().decode(a.subarray(p,e));};
function put(bytes,kind='tinyasr'){const b=new Uint8Array(bytes);const p=x[kind+'_alloc'](b.length);if(!p)throw Error('WASM allocation failed');new Uint8Array(x.memory.buffer,p,b.length).set(b);return [p,b.length];}
function free(a,kind='tinyasr'){x[kind+'_dealloc'](...a);}
async function boot(download=false){
 if(!x){const b=await fetch(new URL('../vendor/tinyasr.wasm',self.location.href)).then(r=>{if(!r.ok)throw Error('TinyASR WASM missing');return r.arrayBuffer()});x=(await WebAssembly.instantiate(b,{env:{now:()=>performance.now()/1000}})).instance.exports;}
 if(!vad)vad=await modelBytes(asrBase+'silero_vad.onnx.gz',download);
 if(!lid){const b=put(await modelBytes(asrBase+'tinylid.bin.gz',download),'tinylid');try{lid=x.tinylid_load(...b);if(!lid)throw Error('TinyLID load failed');}finally{free(b,'tinylid');}const v=put(vad,'tinylid');try{if(x.tinylid_set_vad(lid,...v)!==0)throw Error('TinyLID VAD load failed');}finally{free(v,'tinylid');}lidNames=Array.from({length:x.tinylid_num_languages(lid)},(_,i)=>str(x.tinylid_language(lid,i)));}
}
async function loadAsr(lang,download=false){
 const name=asrModel[lang];if(loaded[name])return loaded[name];
 const a=put(await modelBytes(asrBase+name,download)),v=put(vad),err=x.tinyasr_alloc(256);
 try{const m=x.tinyasr_load(...a,...v,err,256);if(!m)throw Error(str(err)||'TinyASR load failed');return loaded[name]=m;}
 finally{free(a);free(v);x.tinyasr_dealloc(err,256);}
}
// Equivalent to TinyLID's detect pipeline (speech -> predict FAST ->
// restrict), retaining the entire distribution and voiced duration instead
// of interpreting the forced candidate as a reliable identification.
function classify(pcm,selected){
 const a=put(new Uint8Array(pcm.buffer,pcm.byteOffset,pcm.byteLength),'tinylid');
 const c=put(new TextEncoder().encode(selected.join(',')+'\0'),'tinylid');
 const speech=x.tinylid_alloc(pcm.byteLength),size=lidNames.length*4;
 const rawPtr=x.tinylid_alloc(size),restrictedPtr=x.tinylid_alloc(size);
 try{
  if(!speech||!rawPtr||!restrictedPtr)throw Error('TinyLID allocation failed');
  const samples=Number(x.tinylid_speech(lid,a[0],pcm.length,speech));
  if(samples<0)throw Error('TinyLID voice activity detection failed');
  if(samples===0)return {lang:null,candidate:null,confidence:0,speech:false,speechSamples:0};
  if(x.tinylid_predict(lid,speech,samples,16000,0,rawPtr)!==0)throw Error('TinyLID prediction failed');
  if(x.tinylid_restrict(lid,rawPtr,c[0],restrictedPtr)!==0)throw Error('TinyLID candidate restriction failed');
  const raw=new Float32Array(x.memory.buffer,rawPtr,lidNames.length);
  const restricted=new Float32Array(x.memory.buffer,restrictedPtr,lidNames.length);
  return decideLanguage(lidNames,raw,restricted,selected,samples);
 }finally{free(a,'tinylid');free(c,'tinylid');if(speech)x.tinylid_dealloc(speech,pcm.byteLength);if(rawPtr)x.tinylid_dealloc(rawPtr,size);if(restrictedPtr)x.tinylid_dealloc(restrictedPtr,size);}
}
async function recognize(pcm,selected,forced){
 await boot();const detected=selected.includes(forced)?{lang:forced,confidence:1}:classify(pcm,selected);const lang=detected.lang;if(!lang)return {lang:null,text:'',confidence:detected.confidence};
 const m=await loadAsr(lang), l=put(new TextEncoder().encode(lang+'\0')),err=x.tinyasr_alloc(512);
 let f;
 try{f=x.tinyasr_file_new(m,l[0],1,err,512);if(!f)throw Error(str(err)||'ASR session failed');let words=[];
 const drain=()=>{for(let r;(r=x.tinyasr_file_next(f));)words.push(...JSON.parse(str(r)));};
 for(let i=0;i<pcm.length;i+=80000){let ch=pcm.slice(i,i+80000),a=put(ch.buffer);try{x.tinyasr_file_push(f,a[0],ch.length);drain();}finally{free(a);}}
 x.tinyasr_file_finish(f);drain();const text=words.map((w,i)=>(i&&!w.join?' ':'')+w.text).join('').trim();return {lang,text,confidence:detected.confidence};
 }finally{if(f)x.tinyasr_file_free(f);free(l);x.tinyasr_dealloc(err,512);}
}
// One language per Rust session; a rolling classifier controls session
// boundaries. It never replays already assigned speech in the other language.
let live=null,sessionSerial=0;
function trace(event,details={}){
 // Diagnostics are restricted to session IDs, language codes, confidence
 // and lifecycle events. Never send audio or recognized words in the trace.
 postMessage({type:'speechTrace',event:{event,turn:live?.turn??null,...details}});
}
function freeLiveSession(reason='cancel'){
 if(!live?.session)return;
 const session=live.session,id=live.sessionId,lang=live.lang;
 // Disown the handle before calling its destructor. A second close is a no-op.
 live.session=0;live.sessionId=null;live.lang=null;
 x.tinyasr_session_free(session);
 trace('close',{session:id,lang,reason});
}
function cancelLive(reason='cancel'){freeLiveSession(reason);live=null;}
async function prepare(selected){await boot();for(const lang of selected){await loadAsr(lang);await lexicon(lang);}return true;}
function updateTranscript(p){
 const events=p?JSON.parse(str(p)):[];
 applyAsrEvents(live.transcript,events);
 return events;
}
function feedLive(pcm){
 if(!live?.session)throw Error('No active ASR session');
 const a=put(pcm.buffer);
 try{return updateTranscript(x.tinyasr_session_push(live.session,a[0],pcm.length));}finally{free(a);}
}
async function startLiveSession(lang){
 if(live.session)throw Error('Attempted to open a second ASR session');
 const m=await loadAsr(lang),l=put(new TextEncoder().encode(lang+'\0')),err=x.tinyasr_alloc(512);
 // Greedy, low_cpu: the draft refreshes less often, the final text is as
 // accurate. Less speech is discarded now, so phones have more to decode.
 try{live.session=x.tinyasr_session_new(m,l[0],x.tinyasr_clock(),1,1,err,512);if(!live.session)throw Error(str(err)||'Live ASR session failed');}
 finally{free(l);x.tinyasr_dealloc(err,512);}
 live.lang=lang;live.sessionId=++sessionSerial;live.transcript=emptyTranscript();live.audio=[];live.supported=false;
 const actualPtr=x.tinyasr_session_lang(live.session),actual=actualPtr?str(actualPtr):null;
 if(actual!==lang){freeLiveSession('language-mismatch');throw Error('ASR session language mismatch: expected '+lang+', got '+actual);}
 trace('open',{session:live.sessionId,lang,actual});
}
async function evaluateTranscript(lang,text){
 const bits=await lexicon(lang);
 return {lang,text,evidence:assessText(text,lang,word=>bloomHas(bits,word))};
}
async function decodeCandidate(lang,audio){
 const result=await recognize(audio,live.selected,lang);
 return evaluateTranscript(lang,result.text);
}
async function verifyPhrase(audio,preferred,text,detected,supported=false){
 const trials=[];
 if(preferred){
  // A streaming transcript may be incomplete; use the complete file
  // decode for uncertain speech or when it did not produce any text.
  let first=await evaluateTranscript(preferred,text);
  if(!text||!detected.strong||detected.lang!==preferred||first.evidence.coverage<.80){
   const decoded=await decodeCandidate(preferred,audio);
   if(!text||decoded.evidence.coverage>=first.evidence.coverage)first=decoded;
  }
  trials.push(first);
  // Sound that favors this language plus a natural transcript needs no
  // second ASR pass. Numbers/names may lack dictionary entries.
  const agrees=detected.strong?detected.lang===preferred:detected.leaning===preferred&&first.evidence.known>=2;
  if(agrees&&first.text&&first.evidence.coverage>=.80)return first;
 }
 for(const lang of live.selected)if(!trials.some(r=>r.lang===lang))trials.push(await decodeCandidate(lang,audio));
 const picked=lexicalChoice(trials,preferred,{...detected,supported});
 trace('verify',{lang:picked?.lang??null,alternatives:trials.map(r=>({lang:r.lang,coverage:r.evidence.coverage,known:r.evidence.known,words:r.evidence.words}))});
 return picked;
}
// Before translation, independently check the original probabilities and,
// if needed, decode the same short utterance with both existing engines.
// The dictionaries score plausibility; they never modify recognized words.
async function publishPhrase(lang,text,audio){
 if(!audio.length)return;
 const detected=classify(audio,live.selected);
 trace('phrase-language',{candidate:detected.candidate??detected.lang,lang,confidence:detected.confidence,top:detected.top,topConfidence:detected.topConfidence,scores:detected.scores,relatedScores:detected.relatedScores});
 const preferred=detected.strong?detected.lang:lang;
 if(preferred!==lang)text='';
 const result=await verifyPhrase(audio,preferred,text,detected,live.supported&&preferred===lang);
 if(result?.text){
  if(result.lang!==lang)trace('reassign',{from:lang,lang:result.lang,reason:'final-verification'});
  live.completed.push({lang:result.lang,text:result.text});
 }else trace('unknown',{confidence:detected.confidence});
}
// The sound points to neither language: foreign names inside the phrase, or
// other people in the background. Only natural text continues the phrase.
async function confirmContinuation(lang,audio){
 const {evidence}=await decodeCandidate(lang,audio);
 return evidence.known>=2&&evidence.coverage>=.65;
}
async function verifyUnknown(audio,confidence,detected){
 if(shouldVerifyUnknown(detected)){
  // Start with the language the sound favors: if its text is natural, the
  // second decoder is not needed.
  const result=await verifyPhrase(audio,detected.lang??detected.leaning,null,detected);
  if(result?.text){live.completed.push({lang:result.lang,text:result.text});trace('phrase-reset',{lang:result.lang});return;}
 }
 trace('unknown',{confidence});
}
function discardLive(from,to){
 freeLiveSession('language-revision');
 live.audio=[];live.transcript=emptyTranscript();
 trace('reassign',{from,lang:to,reason:'draft-classification'});
}
async function acceptLive(lang,pcm,detected){
 if(live.session&&live.lang!==lang)throw Error('ASR routing owner mismatch');
 if(!live.session)await startLiveSession(lang);
 if(detected?.lang===lang&&(detected.strong||detected.decisive))live.supported=true;
 const actualPtr=x.tinyasr_session_lang(live.session),actual=actualPtr?str(actualPtr):null;
 if(actual!==lang){freeLiveSession('language-mismatch');throw Error('ASR session language mismatch: expected '+lang+', got '+actual);}

 // A commit event means TinyASR froze a sentence. Watch smaller chunks so
 // recognized sentence boundaries can reset the language even if the
 // energy segment has not ended. The Rust session itself fixes language.
 for(let i=0;i<pcm.length;i+=3200){
  const part=pcm.slice(i,i+3200);
  live.audio.push(part);
  const events=feedLive(part);
  if(!events.some(e=>e.type==='commit'&&e.words?.length))continue;
  const words=live.transcript.committed;
  if(!words.length)continue;
  const audio=joinPcm(live.audio);
  const end=words.at(-1)?.end;
  // Word times are relative to the session. Keep uncommitted audio for a
  // fresh classifier; allow a small post-roll for the final phoneme.
  const cut=Number.isFinite(end)&&end>0
    ?Math.min(audio.length,Math.max(640,Math.round((end+.04)*16000)))
    :audio.length;
  const phrase=audio.slice(0,cut);
  const remainder=joinPcm([audio.slice(cut),pcm.slice(i+part.length)]);
  const text=transcriptText(live.transcript,true);
  freeLiveSession('phrase-commit');live.audio=[];live.transcript=emptyTranscript();
  await publishPhrase(lang,text,phrase);
  trace('phrase-reset',{lang});
  return {closed:true,remainder};
 }
}
async function finishLive(reason='turn-end'){
 if(!live.session)return;
 let text;
 const lang=live.lang,audio=joinPcm(live.audio);
 try{updateTranscript(x.tinyasr_session_finish(live.session));text=transcriptText(live.transcript,true);}
 finally{freeLiveSession(reason);live.audio=[];live.transcript=emptyTranscript();}
 await publishPhrase(lang,text,audio);
 trace('phrase-reset',{lang});
}
function startTurn(turn,selected){
 cancelLive('new-turn');
 live={turn,selected:[...selected],session:0,sessionId:null,lang:null,transcript:emptyTranscript(),audio:[],completed:[]};
 live.window=new LanguageWindow({
  classify:pcm=>{
   const detected=classify(pcm,live.selected);
   trace('detect',{candidate:detected.candidate??detected.lang,lang:detected.lang,leaning:detected.leaning,confidence:detected.confidence,speech:detected.speech,speechSamples:detected.speechSamples,scores:detected.scores,relatedScores:detected.relatedScores,top:detected.top,topConfidence:detected.topConfidence,activeSession:live.sessionId});
   return detected;
  },
  accept:acceptLive,finish:finishLive,discard:discardLive,confirm:confirmContinuation,
  // Unknown windows are discarded locally; never retain/replay their PCM.
  unknown:verifyUnknown
 });
}
function liveResult(turn){
 return {turn,lang:live.lang,text:transcriptText(live.transcript),completed:live.completed.splice(0)};
}
async function streamPush(turn,pcm,selected){
 await boot();
 if(live?.turn!==turn)startTurn(turn,selected);
 try{await live.window.push(pcm);return liveResult(turn);}
 catch(e){cancelLive('error');throw e;}
}
async function streamFinish(turn){
 if(live?.turn!==turn)return {turn,lang:null,text:'',completed:[]};
 try{await live.window.push(null,true);return liveResult(turn);}
 finally{cancelLive('turn-end');}
}
async function install(a,b){
 if(!models[a+'-'+b]||!models[b+'-'+a])throw Error('Unsupported pair');
 for(const file of asrFiles(a,b)){report(file);await modelBytes(asrBase+file,true);}
 // Download the exact quantized OPUS-MT assets first. Inference is initialized lazily;
 // installation does not allocate two large ONNX sessions.
 for(const [from,to] of [[a,b],[b,a]]){
  const m=models[from+'-'+to];
  const needed=translationFiles;
  for(const file of needed){
   if(!m.files.includes(file))throw Error('Missing model asset: '+file);
   const url=modelUrl(m,file);
   report(from+' → '+to+' · '+file);
   if(!(await localCache.readable(url))){const r=await fetch(url);if(!r.ok)throw Error('Download failed: '+r.status+' '+file);await localCache.put(url,r);}
  }
 }
 return true;
}
let queue=Promise.resolve();
onmessage=({data:d})=>{queue=queue.then(async()=>{try{let result;if(d.type==='install')result=await install(...d.languages);else if(d.type==='prepare')result=await prepare(d.languages);else if(d.type==='streamPush')result=await streamPush(d.turn,d.pcm,d.languages);else if(d.type==='streamFinish')result=await streamFinish(d.turn,d.languages);else if(d.type==='streamCancel'){cancelLive();result=true;}else throw Error('Unknown command');postMessage({id:d.id,result});}catch(e){postMessage({id:d.id,error:String(e.message||e)});}});};
