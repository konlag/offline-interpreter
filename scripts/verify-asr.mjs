import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const root=process.cwd();
const modelDir=process.argv[2], audioDir=process.argv[3];
if(!modelDir||!audioDir)throw Error('Usage: node scripts/verify-asr.mjs <model-directory> <raw-f32le-audio-directory>');
const workerName=(await fs.readdir(root+'/dist/assets')).find(f=>f.startsWith('engine.worker-'));
globalThis.self={location:{href:pathToFileURL(root+'/dist/assets/'+workerName).href}};
globalThis.onmessage=null;
globalThis.indexedDB={open(){
 const req={result:{transaction(){return {objectStore(){return {get(key){
 const r={};fs.readFile(path.join(modelDir,key.split('/').pop())).then(b=>{r.result={blob:new Blob([b]),headers:[]};r.onsuccess();}).catch(e=>{r.error=e;r.onerror();});return r;
 }}}}}}};
 queueMicrotask(()=>req.onsuccess());return req;
}};
globalThis.fetch=async url=>new Response(await fs.readFile(new URL(url)));
await import(pathToFileURL(root+'/dist/assets/'+workerName));
let nextId=0;
const lifecycle=[];
function rpc(type,params={}){
 return new Promise((resolve,reject)=>{let id=++nextId;globalThis.postMessage=d=>{if(d.type==='speechTrace')lifecycle.push(d.event);if(d.id===id)d.error?reject(new Error(d.error)):resolve(d.result);};globalThis.onmessage({data:{id,type,languages:['ru','es'],...params}});});
}
const samples={};
for(const s of ['ru1','es1','ru2','es2']){
 const b=await fs.readFile(path.join(audioDir,s+'.pcm'));samples[s]=new Float32Array(b.buffer,b.byteOffset,b.byteLength/4);
 console.log(s,samples[s].length/16000);
}
await rpc('prepare');
const results=[];
async function feed(name,turn,final=true){
 const pcm=samples[name],completed=[];
 for(let i=0;i<pcm.length;i+=6400){
  const r=await rpc('streamPush',{turn,pcm:pcm.slice(i,i+6400)});
  completed.push(...(r.completed||[]));
 }
 if(final){const r=await rpc('streamFinish',{turn});completed.push(...(r.completed||[]));if(r.text)completed.push(r);}
 console.log(name,completed.map(r=>[r.lang,r.text,r.confidence]));
 return completed;
}
const begin=performance.now();
for(let i=0;i<12;i++){const name=['ru1','es1','ru2','es2'][i%4];const r=await feed(name,'turn'+i);assert.ok(r.some(x=>x.lang===name.slice(0,2)&&x.text));assert.ok(r.every(x=>x.lang===name.slice(0,2)));results.push([name,r.map(x=>({lang:x.lang,text:x.text}))]);}
console.log('separate',JSON.stringify(results),'ms',Math.round(performance.now()-begin));
// Single uninterrupted energy segment, alternating actual synthetic speech.
// Simulates background preventing the main-thread energy separator.
const mixed=[];
for(const s of ['ru1','es1','ru2','es2'])mixed.push(...await feed(s,'mixed',false));
const r=await rpc('streamFinish',{turn:'mixed'});mixed.push(...r.completed);
assert.deepEqual(mixed.map(x=>x.lang).filter((lang,i,a)=>i===0||lang!==a[i-1]),['ru','es','ru','es']);
assert.ok(mixed.every(x=>x.text));console.log('mixed finish',mixed.map(x=>[x.lang,x.text]));

// Same-language and opposite-language phrases with an acoustic pause but
// without a main-thread streamFinish in between. The committed first phrase
// must release its decoder before the next phrase is classified.
samples.pause=new Float32Array(16000);
const sameTurn=[],sameTraceStart=lifecycle.length;
for(const name of ['ru2','pause','ru2','pause','es2'])sameTurn.push(...await feed(name,'same-energy-turn',false));
sameTurn.push(...(await rpc('streamFinish',{turn:'same-energy-turn'})).completed);
assert.ok(sameTurn.filter(x=>x.lang==='ru').length>=2,'Two same-language phrases must be independent');
assert.ok(sameTurn.some(x=>x.lang==='es'&&x.text));
const sameTrace=lifecycle.slice(sameTraceStart);
assert.ok(sameTrace.filter(e=>e.event==='open'&&e.lang==='ru').length>=2);
assert.ok(sameTrace.some(e=>e.event==='close'&&e.reason==='phrase-commit'),'Expected TinyASR commit to reset a phrase');
console.log('same energy segment phrase resets',sameTurn.map(x=>[x.lang,x.text]));

// A missed finish or an explicit cancellation must release the old handle.
await feed('ru1','abandoned',false);
const afterAbandon=await feed('es1','replacement',true);
assert.ok(afterAbandon.some(r=>r.lang==='es'&&r.text));
await feed('ru1','cancelled',false);
await rpc('streamCancel');

// Non-speech and an optional low-confidence recorded fixture must not emit
// a transcript or PCM for manual correction, and valid speech after them
// continues on the same streaming RPC without a worker restart.
async function checkIgnored(name,audio) {
 samples[name]=audio;
 const result=await feed(name,'ignored-'+name,true);
 assert.deepEqual(result,[],'Ignored fragment produced a message');
}
await checkIgnored('silence',new Float32Array(48000));
const uncertainFile=path.join(audioDir,'unknown.pcm');
try {
 await fs.access(uncertainFile);
 const unknown=await fs.readFile(uncertainFile);
 const traceStart=lifecycle.length;
 await checkIgnored('unknown',new Float32Array(unknown.buffer,unknown.byteOffset,unknown.byteLength/4));
 assert.ok(lifecycle.slice(traceStart).some(e=>e.event==='unknown'),'Expected a low-confidence speech fixture');
}catch(e){if(e.code!=='ENOENT')throw e;}
assert.ok((await feed('ru2','after-ignored-ru')).some(x=>x.lang==='ru'&&x.text));
assert.ok((await feed('es2','after-ignored-es')).some(x=>x.lang==='es'&&x.text));

// Optional complete short phrases, compared with the deliberately clipped
// unknown fixture above. In the old policy all of these low-probability
// greetings were discarded even though one selected language dominated.
for(const [file,lang] of [['short-es','es'],['short-es2','es'],['short-es3','es'],['short-es4','es'],['short-ru','ru']]){
 try{
  const bytes=await fs.readFile(path.join(audioDir,file+'.pcm'));
  samples[file]=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4);
 }catch(e){if(e.code==='ENOENT')continue;throw e;}
 const completed=await feed(file,'short-'+file);
 assert.ok(completed.some(x=>x.lang===lang&&x.text),'Complete short phrase was not recognized');
 assert.ok(completed.every(x=>x.lang===lang),'Wrong-language short phrase');
}

// Optional short, user-reported phrases in two Spanish voices and synthetic
// Russian-accent approximation. Test classification and final output, not
// just the candidate probability. Severe accent may remain unclassified
// but must never become forced Russian merely because TinyLID said uk.
for(const file of ['es_ar_muybien','es_ar_muchas','es_ar_frase','es_es_muybien','es_es_muchas','es_es_frase','es_accent_muchas','es_accent_frase','ru_test','ru_hello','ru_bien','es_accent_muybien']){
 try{
  const bytes=await fs.readFile(path.join(audioDir,file+'.pcm'));
  samples[file]=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4);
 }catch(e){if(e.code==='ENOENT')continue;throw e;}
 const result=await feed(file,'verification-'+file),expected=file.startsWith('ru_')?'ru':'es';
 assert.ok(result.every(x=>x.lang===expected),'Wrong-language output '+file);
 if(file!=='es_accent_muybien')assert.ok(result.some(x=>x.text),'Missing expected message '+file);
}

// Audit the actual WASM session language, not only reconstructed JS output.
let active=null,opened=0,closed=0;
for(const e of lifecycle){
 if(e.event==='open'){
  assert.equal(active,null,'Opening while another Rust session is still live');
  assert.equal(e.actual,e.lang,'Rust decoder language mismatch');active=e;opened++;
 }else if(e.event==='close'){
  assert.ok(active,'Closing without an active Rust session');
  assert.equal(e.session,active.session,'Closed another session');
  assert.equal(e.lang,active.lang);active=null;closed++;
 }
}
assert.equal(active,null);assert.equal(opened,closed);
console.log('WASM session lifecycle audit',JSON.stringify({opened,closed}));
