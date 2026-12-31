// Model files are stored under their pinned upstream URLs as keys only.
// No network transport is needed to retrieve them after installation.
export const translationFiles=['config.json','generation_config.json','tokenizer.json','tokenizer_config.json','onnx/encoder_model_quantized.onnx','onnx/decoder_model_merged_quantized.onnx'];
export const modelUrl=(model,file)=>'https://huggingface.co/'+model.repo+'/resolve/'+model.revision+'/'+file;
export const basename=url=>String(url).split('/').pop();

export function makeOfflineFetch(fetchFn,base,missingPrefix='/__offline_model_cache__/'){
 const own=new URL(base);
 return async (resource,options)=>{
  const url=new URL(typeof resource==='string'||resource instanceof URL?resource:resource.url,base);
  if(url.protocol==='blob:'||url.protocol==='data:')return fetchFn(resource,options);
  if(url.protocol!==own.protocol||url.host!==own.host)throw Error('Offline policy blocked a remote request: '+url.host);
  // Transformers.js probes optional model files; the cache is authoritative.
  // Do not ask the WebView's local asset server for nonexistent model paths.
  if(url.pathname.startsWith(missingPrefix))return new Response(null,{status:404});
  return fetchFn(resource,options);
 };
}
export async function readBlobInChunks(blob,{chunkSize=8*1024*1024}={}){
 const out=new Uint8Array(blob.size);
 for(let at=0;at<blob.size;at+=chunkSize){
  const end=Math.min(at+chunkSize,blob.size),chunk=new Uint8Array(await blob.slice(at,end).arrayBuffer());
  if(chunk.byteLength!==end-at)throw Error('Unexpected cached file length');
  out.set(chunk,at);
 }
 return out.buffer;
}
export function isTransientLocalError(error){
 return /network error|failed to fetch|error loading local runtime|engine worker failed|engine worker message failed|engine timeout|local cache read failed/i.test(String(error?.message??error));
}
