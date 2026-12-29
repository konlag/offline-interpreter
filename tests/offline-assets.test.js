import test from 'node:test';import assert from 'node:assert/strict';
import {makeOfflineFetch,readBlobInChunks,translationFiles,modelUrl} from '../src/offline-assets.js';
import {TranslationRouter} from '../src/rpc.js';
test('translation cache fallback returns 404 without network, remote fetches are rejected',async()=>{
 const seen=[],fetch=makeOfflineFetch(async url=>{seen.push(url);return new Response('wasm')},'https://localhost/assets/translation.js');
 const missing=await fetch('/__offline_model_cache__/Xenova/missing.json');assert.equal(missing.status,404);assert.deepEqual(seen,[]);
 await assert.rejects(fetch('https://huggingface.co/file'),/Offline policy/);assert.deepEqual(seen,[]);
 await fetch('https://localhost/vendor/ort/file.wasm');assert.deepEqual(seen,['https://localhost/vendor/ort/file.wasm']);
});
test('chunked Blob reading preserves legacy cached file content',async()=>{
 const data=new Uint8Array(41).map((_,i)=>i);
 const recovered=await readBlobInChunks(new Blob([data]),{chunkSize:7});
 assert.deepEqual(new Uint8Array(recovered),data);
});
test('translation retries transient local stream failures once on a fresh worker',async()=>{
 let created=0,calls=0;const router=new TranslationRouter(()=>{created++;return {call:async()=>{if(++calls===1)throw Error('loading local model: network error');return 'ok'},reset(){}}});
 assert.equal(await router.translate('ru','es','test'),'ok');assert.equal(created,2);assert.equal(calls,2);
});
test('a missing cache file is not retried or downloaded during inference',async()=>{
 let calls=0;const router=new TranslationRouter(()=>({call:async()=>{calls++;throw Error('Local model missing: tokenizer.json')},reset(){}}));
 await assert.rejects(router.translate('ru','es','test'),/Local model missing/);assert.equal(calls,1);
});
test('pinned model cache keys match pack download keys',()=>{
 assert.equal(translationFiles.length,6);assert.equal(modelUrl({repo:'Xenova/test',revision:'abc'},'tokenizer.json'),'https://huggingface.co/Xenova/test/resolve/abc/tokenizer.json');
});
