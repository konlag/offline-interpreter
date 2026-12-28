const dbPromise=new Promise((resolve,reject)=>{const req=indexedDB.open('offline-models-v1',1);req.onupgradeneeded=()=>req.result.createObjectStore('files');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
const keyOf=k=>typeof k==='string'?k:k.url;
async function get(k){const db=await dbPromise;return new Promise((resolve,reject)=>{const req=db.transaction('files').objectStore('files').get(keyOf(k));req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
export const localCache={
 async match(k){const b=await get(k);return b?new Response(b.blob,{headers:b.headers}):undefined;},
 async put(k,response){const record={blob:await response.blob(),headers:[...response.headers]};const db=await dbPromise;await new Promise((resolve,reject)=>{const t=db.transaction('files','readwrite');t.objectStore('files').put(record,keyOf(k));t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});}
};
export async function modelBytes(url,allowDownload=false){
 let r=await localCache.match(url);
 if(!r){if(!allowDownload)throw Error('Model not installed: '+url.split('/').pop());r=await fetch(url);if(!r.ok)throw Error('Download failed: '+r.status);await localCache.put(url,r.clone());}
 let b=await r.arrayBuffer();if(new Uint8Array(b,0,2)[0]===31&&new Uint8Array(b,0,2)[1]===139)b=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();return b;
}
