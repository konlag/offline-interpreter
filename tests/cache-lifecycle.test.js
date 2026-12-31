import test from 'node:test';import assert from 'node:assert/strict';
test('local cache keeps stored models after a closed IndexedDB connection and reopens',async t=>{
 const old=globalThis.indexedDB;let opened=0,closed=0,fail=false;
 const record={blob:new Blob(['model data']),headers:[]};
 globalThis.indexedDB={open(){
  opened++;const db={close(){closed++;},transaction(){
   if(fail){fail=false;throw new DOMException('database closed','InvalidStateError');}
   return {objectStore(){return {get(){const req={result:record};queueMicrotask(()=>req.onsuccess());return req;}}}};
  }};
  const req={result:db};queueMicrotask(()=>req.onsuccess());return req;
 }};
 t.after(()=>{globalThis.indexedDB=old;});
 const {localCache}=await import('../src/cache.js');
 assert.equal(await (await localCache.match('model')).text(),'model data');fail=true;
 assert.equal(await (await localCache.match('model')).text(),'model data');
 assert.equal(opened,2);assert.equal(closed,1);
});
