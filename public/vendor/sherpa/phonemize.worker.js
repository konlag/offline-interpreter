/* Piper text frontend isolated from the Sherpa inference WASM globals. */
const dir = new URL('runtime/piper-phonemize/', self.location.href);
const ready = new Promise((resolve,reject)=>{
 self.Module = {
  locateFile: filename => new URL(filename,dir).href,
  onAbort: reason => reject(Error(String(reason))),
  onRuntimeInitialized: () => {
   try {
    if(piperPhonemizeInitialize()<0)throw Error('Phonemizer initialization failed');
    resolve();
   } catch(e){reject(e);}
  }
 };
 importScripts(new URL('piper-phonemize.js',dir).href);
 importScripts(new URL('piper-phonemize-wasm-main.js',dir).href);
});
self.onmessage=async({data:d})=>{
 try{
  await ready;
  if(d.type!=='phonemize')throw Error('Unknown phonemizer request');
  const result=piperPhonemize(d.text,d.voice)?.filter(v=>v.length);
  if(!result?.length)throw Error('No pronounceable text');
  postMessage({id:d.id,result});
 }catch(e){postMessage({id:d.id,error:String(e.message||e)});}
};
