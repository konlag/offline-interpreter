// GPL-3.0: TinyASR C/WASM API, upstream pinned in catalog.js.
import {env,pipeline} from '@huggingface/transformers';
import models from './models.json';
import {localCache,modelBytes} from './cache.js';
import {asrBase,asrFiles,asrModel,routeLanguage} from './catalog.js';
env.allowLocalModels=true; env.allowRemoteModels=false;
env.useBrowserCache=false; env.useCustomCache=true; env.customCache=localCache;
env.backends.onnx.wasm.numThreads=1;
env.backends.onnx.wasm.wasmPaths=new URL('../vendor/ort/',self.location.href).href;
let x,lid,vad,loaded={},current=null,currentPair=null;
const report=(message)=>postMessage({type:'progress',message});
const str=p=>{const a=new Uint8Array(x.memory.buffer);let e=p;while(a[e])e++;return new TextDecoder().decode(a.subarray(p,e));};
function put(bytes,kind='tinyasr'){const b=new Uint8Array(bytes);const p=x[kind+'_alloc'](b.length);if(!p)throw Error('WASM allocation failed');new Uint8Array(x.memory.buffer,p,b.length).set(b);return [p,b.length];}
function free(a,kind='tinyasr'){x[kind+'_dealloc'](...a);}
async function boot(download=false){
 if(!x){const b=await fetch(new URL('../vendor/tinyasr.wasm',self.location.href)).then(r=>{if(!r.ok)throw Error('TinyASR WASM missing');return r.arrayBuffer()});x=(await WebAssembly.instantiate(b,{env:{now:()=>performance.now()/1000}})).instance.exports;}
 if(!vad)vad=await modelBytes(asrBase+'silero_vad.onnx.gz',download);
 if(!lid){const b=put(await modelBytes(asrBase+'tinylid.bin.gz',download),'tinylid');try{lid=x.tinylid_load(...b);if(!lid)throw Error('TinyLID load failed');}finally{free(b,'tinylid');}}
}
async function loadAsr(lang,download=false){
 const name=asrModel[lang];if(loaded[name])return loaded[name];
 const a=put(await modelBytes(asrBase+name,download)),v=put(vad),err=x.tinyasr_alloc(256);
 try{const m=x.tinyasr_load(...a,...v,err,256);if(!m)throw Error(str(err)||'TinyASR load failed');return loaded[name]=m;}
 finally{free(a);free(v);x.tinyasr_dealloc(err,256);}
}
function classify(pcm,selected){
 const a=put(pcm.buffer,'tinylid'), n=x.tinylid_num_languages(lid), p=x.tinylid_alloc(n*4);
 try{if(x.tinylid_predict(lid,a[0],pcm.length,16000,0,p)!==0)throw Error('TinyLID failed');const probs=new Float32Array(x.memory.buffer,p,n).slice(),scores={};for(let i=0;i<n;i++)scores[str(x.tinylid_language(lid,i))]=probs[i];return routeLanguage(scores,selected);}
 finally{free(a,'tinylid');x.tinylid_dealloc(p,n*4);}
}
async function recognize(pcm,selected){
 await boot();const lang=classify(pcm,selected);if(!lang)return {lang:null,text:''};
 const m=await loadAsr(lang), l=put(new TextEncoder().encode(lang+'\0')),err=x.tinyasr_alloc(512);
 let f;
 try{f=x.tinyasr_file_new(m,l[0],1,err,512);if(!f)throw Error(str(err)||'ASR session failed');let words=[];
 const drain=()=>{for(let r;(r=x.tinyasr_file_next(f));)words.push(...JSON.parse(str(r)));};
 for(let i=0;i<pcm.length;i+=80000){let ch=pcm.slice(i,i+80000),a=put(ch.buffer);try{x.tinyasr_file_push(f,a[0],ch.length);drain();}finally{free(a);}}
 x.tinyasr_file_finish(f);drain();const text=words.map((w,i)=>(i&&!w.join?' ':'')+w.text).join('').trim();return {lang,text};
 }finally{if(f)x.tinyasr_file_free(f);free(l);x.tinyasr_dealloc(err,512);}
}
async function translator(from,to,download=false){
 const key=from+'-'+to;if(currentPair===key&&current)return current;
 if(current){await current.dispose();current=null;currentPair=null;}
 const m=models[key];if(!m)throw Error('Unsupported translation direction: '+key);
 env.allowRemoteModels=download;env.allowLocalModels=!download;
 try{current=await pipeline('translation',m.repo,{revision:m.revision,dtype:'q8',device:'wasm',local_files_only:!download,progress_callback:p=>{if(p.status==='progress')report(key+' · '+p.file+' · '+Math.round(p.progress||0)+'%');}});currentPair=key;return current;}
 finally{env.allowRemoteModels=false;env.allowLocalModels=true;}
}
async function install(a,b){
 if(!models[a+'-'+b]||!models[b+'-'+a])throw Error('Unsupported pair');
 for(const file of asrFiles(a,b)){report(file);await modelBytes(asrBase+file,true);}
 await boot();await loadAsr(a);await loadAsr(b);
 // Download the exact quantized OPUS-MT assets first. Inference is initialized lazily;
 // installation does not allocate two large ONNX sessions.
 for(const [from,to] of [[a,b],[b,a]]){
  const m=models[from+'-'+to];
  const needed=['config.json','generation_config.json','tokenizer.json','tokenizer_config.json','onnx/encoder_model_quantized.onnx','onnx/decoder_model_merged_quantized.onnx'];
  for(const file of needed){
   if(!m.files.includes(file))throw Error('Missing model asset: '+file);
   const url='https://huggingface.co/'+m.repo+'/resolve/'+m.revision+'/'+file;
   report(from+' → '+to+' · '+file);
   if(!(await localCache.match(url))){const r=await fetch(url);if(!r.ok)throw Error('Download failed: '+r.status+' '+file);await localCache.put(url,r);}
  }
 }
 return true;
}
let queue=Promise.resolve();
onmessage=({data:d})=>{queue=queue.then(async()=>{try{let result;if(d.type==='install')result=await install(...d.languages);else if(d.type==='recognize')result=await recognize(d.pcm,d.languages);else if(d.type==='translate'){const t=await translator(d.from,d.to);const r=await t(d.text,{max_new_tokens:128,num_beams:1});result=r[0].translation_text;}else throw Error('Unknown command');postMessage({id:d.id,result});}catch(e){postMessage({id:d.id,error:String(e.message||e)});}});};
