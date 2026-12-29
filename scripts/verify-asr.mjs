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
function rpc(type,params={}){
 return new Promise((resolve,reject)=>{let id=++nextId;globalThis.postMessage=d=>{if(d.id===id)d.error?reject(new Error(d.error)):resolve(d.result);};globalThis.onmessage({data:{id,type,languages:['ru','es'],...params}});});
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
assert.deepEqual(mixed.map(x=>x.lang),['ru','es','ru','es']);
assert.ok(mixed.every(x=>x.text));console.log('mixed finish',mixed.map(x=>[x.lang,x.text]));
