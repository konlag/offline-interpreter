import {readBlobInChunks,basename} from './offline-assets.js';
import {withDeadline} from './lifecycle.js';
let dbInstance=null,opening=null;
function reopen(db){if(dbInstance===db){dbInstance=null;try{db.close?.();}catch{}}}
async function getDb(){
 if(dbInstance)return dbInstance;
 if(!opening){
  let stale=false;
  const request=new Promise((resolve,reject)=>{
   const req=indexedDB.open('offline-models-v1',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('files');
   req.onsuccess=()=>{
    const db=req.result;
    if(stale){db.close?.();return;}
    db.onclose=()=>reopen(db);db.onversionchange=()=>reopen(db);
    dbInstance=db;resolve(db);
   };
   req.onerror=()=>reject(req.error||Error('Local cache open failed'));
   req.onblocked=()=>reject(Error('Local cache is blocked'));
  });
  opening=withDeadline(request,15000,'Local cache open timed out').catch(e=>{stale=true;throw e;}).finally(()=>{opening=null;});
 }
 return opening;
}
const keyOf=k=>typeof k==='string'?k:k.url;
async function get(k){
 let last;
 for(let attempt=0;attempt<2;attempt++){
  let db;
  try{
   db=await getDb();
   return await withDeadline(new Promise((resolve,reject)=>{
    const tx=db.transaction('files'),req=tx.objectStore('files').get(keyOf(k));
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||Error('Local cache read failed'));
    tx.onabort=()=>reject(tx.error||Error('Local cache read aborted'));
   }),20000,'Local cache read timed out');
  }catch(e){
   last=e;
   if(db)reopen(db);
  }
 }
 throw Error('Local cache read failed: '+String(last?.message||last));
}
const label=k=>basename(keyOf(k));
async function readRecord(k,first){
 let record=first,last;
 for(let attempt=0;attempt<2;attempt++){
  try{
   if(!record)record=await get(k);
   if(!record?.blob?.size)throw Error('Missing or empty cached model');
   return await readBlobInChunks(record.blob);
  }catch(e){last=e;record=null;}
 }
 throw Error('Local cache read failed: '+label(k)+'. '+String(last?.message||last)+'; verify the language pack in Settings.');
}
export const localCache={
 async match(k){const b=await get(k);return b?new Response(b.blob,{headers:b.headers}):undefined;},
 async has(k){const b=await get(k);return !!b?.blob?.size;},
 // A local Response with arrayBuffer supplied directly from IndexedDB Blob
 // slices. Avoid the Chromium/WebView Response.body stream used for download
 // progress, which can fail with "network error" for large IDB-backed Blobs.
 async matchDirect(k){
  let b;
  try{b=await get(k);}catch(e){
   const failed=new Response(null);
   failed.arrayBuffer=()=>Promise.reject(Error('Local cache read failed: '+label(k)+'. '+String(e.message||e)));
   return failed;
  }
  if(!b?.blob?.size)return undefined;
  const response=new Response(b.blob,{headers:{'Content-Type':b.blob.type||'application/octet-stream','Content-Length':String(b.blob.size)}});
  response.arrayBuffer=()=>readRecord(k,b);
  return response;
 },
 // Only called during explicit pack installation/repair. Check existing
 // files without discarding other installed packs or downloading them again.
 async readable(k){
  try{
   const b=await get(k);if(!b?.blob?.size)return false;
   const blob=b.blob,step=8*1024*1024;
   for(let i=0;i<blob.size;i+=step){
    const part=await blob.slice(i,i+step).arrayBuffer();
    if(part.byteLength!==Math.min(step,blob.size-i))return false;
   }
   return true;
  }catch{return false;}
 },
 async put(k,response){const record={blob:await response.blob(),headers:[...response.headers]};const db=await getDb();await withDeadline(new Promise((resolve,reject)=>{const t=db.transaction('files','readwrite');t.objectStore('files').put(record,keyOf(k));t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);}),60000,'Local cache write timed out');}
};
export async function modelBytes(url,allowDownload=false){
 let r=await localCache.match(url);
 if(allowDownload&&r&&!await localCache.readable(url))r=undefined;
 if(!r){if(!allowDownload)throw Error('Model not installed: '+url.split('/').pop());r=await fetch(url);if(!r.ok)throw Error('Download failed: '+r.status);await localCache.put(url,r.clone());}
 let b=await r.arrayBuffer();if(b.byteLength>=2&&new Uint8Array(b,0,2)[0]===31&&new Uint8Array(b,0,2)[1]===139)b=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();return b;
}
