import {env,pipeline} from '@huggingface/transformers';
import models from './models.json';
import {localCache} from './cache.js';
import {makeOfflineFetch,modelUrl,translationFiles} from './offline-assets.js';

// Use a cache-only model adapter and explicitly restrict every fetch in the
// translation worker to packaged runtime assets. The upstream URLs are keys,
// not requests. No fallback to a remote model or runtime CDN is possible.
env.allowLocalModels=true;
env.allowRemoteModels=false;
env.localModelPath='/__offline_model_cache__/';
env.useBrowserCache=false;
env.useCustomCache=true;
env.customCache={match:key=>localCache.matchDirect(key),put:()=>{throw Error('Translation worker cannot download model files');}};
globalThis.fetch=makeOfflineFetch(globalThis.fetch.bind(globalThis),self.location.href);
env.backends.onnx.wasm.numThreads=1;
const ortDir=new URL('../vendor/ort/',self.location.href);
env.backends.onnx.wasm.wasmPaths={
 mjs:new URL('ort-wasm-simd-threaded.jsep.mjs',ortDir).href,
 wasm:new URL('ort-wasm-simd-threaded.jsep.wasm',ortDir).href
};
let current=null, currentKey=null, queue=Promise.resolve();
async function localRuntime(){
 const url=new URL('ort-wasm-simd-threaded.jsep.wasm',ortDir);
 let last;
 for(let i=0;i<2;i++){
  try{
   const response=await fetch(url);
   if(!response.ok)throw Error('HTTP '+response.status);
   const data=await response.arrayBuffer();
   if(data.byteLength<4||new DataView(data).getUint32(0)!==0x0061736d)throw Error('Invalid WASM binary');
   return data;
  }catch(e){last=e;}
 }
 throw Error('Error loading local runtime: '+url.pathname+' · '+String(last?.message||last));
}
onmessage=({data:d})=>{queue=queue.then(async()=>{
 let phase='translation';
 try{
  const key=d.from+'-'+d.to,m=models[key];
  if(!m)throw Error('Unsupported translation direction: '+key);
  if(currentKey!==null&&currentKey!==key)throw Error('Unexpected model direction');
  if(!current){
   phase='checking local models';
   for(const file of translationFiles){
    if(!await localCache.has(modelUrl(m,file)))throw Error('Local model missing: '+file+'; verify the language pack in Settings.');
   }
   postMessage({type:'progress',message:key+' · loading local runtime'});
   phase='loading local runtime';
   env.backends.onnx.wasm.wasmBinary=await localRuntime();
   phase='loading local model';
   postMessage({type:'progress',message:key+' · loading local model'});
   // Do not specify a progress callback: Transformers.js otherwise uses a
   // streaming reader for cached Blobs, despite this being a fully offline load.
   try{current=await pipeline('translation',m.repo,{revision:m.revision,dtype:'q8',device:'wasm',local_files_only:true});}
   finally{env.backends.onnx.wasm.wasmBinary=undefined;}
   currentKey=key;
  }
  phase='translation inference';
  const r=await current(d.text,{max_new_tokens:128,num_beams:1});
  if(typeof r[0]?.translation_text!=='string'||!r[0].translation_text.trim())throw Error('Empty translation: '+key);
  postMessage({id:d.id,result:r[0].translation_text});
 }catch(e){postMessage({id:d.id,error:phase+': '+String(e.message||e)});}
});};
