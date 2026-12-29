/* Sherpa-onnx 2.0.4 TTS, one selected Piper model per worker. */
const dir=new URL('runtime/',self.location.href);
const ready=new Promise((resolve,reject)=>{
 self.Module={
  locateFile: filename=>new URL(filename,dir).href,
  onAbort: reason=>reject(Error(String(reason))),
  onRuntimeInitialized: ()=>resolve()
 };
 importScripts(new URL('sherpa-onnx-tts.js',dir).href);
 importScripts(new URL('sherpa-onnx-wasm-main-tts.js',dir).href);
});
let tts;
self.onmessage=async({data:d})=>{
 try{
  await ready;
  if(d.type==='load'){
   if(tts)throw Error('Voice already loaded');
   // FS_createDataFile permits ownership of the transferred model buffer.
   Module.FS_createDataFile('/','model.onnx',new Uint8Array(d.model),true,false,true);
   Module.FS_createDataFile('/','tokens.txt',new Uint8Array(d.tokens),true,false,true);
   tts=createOfflineTts(Module);
   Module.FS_unlink('/model.onnx');
   Module.FS_unlink('/tokens.txt');
   postMessage({id:d.id,result:{sampleRate:tts.sampleRate}});
  }else if(d.type==='generate'){
   if(!tts)throw Error('Voice not loaded');
   const audio=tts.generateWithConfig(d.text,{sid:0,speed:1.0,phonemeCodepoints:d.phonemes});
   if(!audio.samples.length||audio.sampleRate<=0)throw Error('Empty synthesized audio');
   postMessage({id:d.id,result:audio},[audio.samples.buffer]);
  }else throw Error('Unknown TTS request');
 }catch(e){postMessage({id:d.id,error:String(e.message||e)});}
};
