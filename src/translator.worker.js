import {env,pipeline} from '@huggingface/transformers';
import models from './models.json';
import {localCache} from './cache.js';
env.allowLocalModels=true;
env.allowRemoteModels=false;
env.useBrowserCache=false;
env.useCustomCache=true;
env.customCache=localCache;
env.backends.onnx.wasm.numThreads=1;
env.backends.onnx.wasm.wasmPaths=new URL('../vendor/ort/',self.location.href).href;
let current=null, currentKey=null, queue=Promise.resolve();
onmessage=({data:d})=>{queue=queue.then(async()=>{
 try{
  const key=d.from+'-'+d.to,m=models[key];
  if(!m)throw Error('Unsupported translation direction: '+key);
  // A worker owns one direction. The caller terminates this worker on a
  // direction change so the previous ONNX/WASM heap can actually be reclaimed.
  if(currentKey!==null&&currentKey!==key)throw Error('Unexpected model direction');
  if(!current){
   postMessage({type:'progress',message:key+' · loading model'});
   current=await pipeline('translation',m.repo,{revision:m.revision,dtype:'q8',device:'wasm',local_files_only:true,progress_callback:p=>{if(p.status==='progress')postMessage({type:'progress',message:key+' · '+p.file+' · '+Math.round(p.progress||0)+'%'});}});
   currentKey=key;
  }
  const r=await current(d.text,{max_new_tokens:128,num_beams:1});
  if(typeof r[0]?.translation_text!=='string'||!r[0].translation_text.trim())throw Error('Empty translation: '+key);
  postMessage({id:d.id,result:r[0].translation_text});
 }catch(e){postMessage({id:d.id,error:String(e.message||e)});}
});};
