import test from 'node:test';import assert from 'node:assert/strict';
import {PlaybackQueue} from '../src/playback-queue.js';
const tick=()=>new Promise(r=>setTimeout(r,0));
test('auto toggle and manual replay route audio to selected language in order',async()=>{
 const events=[];const q=new PlaybackQueue({synthesize:async(lang,text)=>{events.push([lang,text]);return text;},play:async(text)=>events.push(['play',text])});
 assert.equal(await q.enqueue('es','Hola',true),false);
 q.setAuto(true);
 const a=q.enqueue('es','Hola',true),b=q.enqueue('ru','Привет',true);
 assert.equal(await a,true);assert.equal(await b,true);
 q.setAuto(false);assert.equal(await q.enqueue('es','Hola',true),false);
 assert.equal(await q.enqueue('es','Hola'),true);
 assert.deepEqual(events,[['es','Hola'],['play','Hola'],['ru','Привет'],['play','Привет'],['es','Hola'],['play','Hola']]);
});
test('clear invalidates both synthesis and queued messages',async()=>{
 let resolve;const first=new Promise(r=>resolve=r),events=[];
 const q=new PlaybackQueue({synthesize:async(_l,t)=>t==='old'?first:t,play:async(a)=>events.push(a),interrupt:()=>events.push('stop')});
 const a=q.enqueue('ru','old'),b=q.enqueue('es','queued');await tick();
 q.clear();const c=q.enqueue('es','new');resolve('old');
 assert.equal(await a,false);assert.equal(await b,false);assert.equal(await c,true);assert.deepEqual(events,['stop','new']);
});
test('disabling automatic speech interrupts active auto and skips pending auto but permits replay',async()=>{
 let finish;const events=[];const q=new PlaybackQueue({synthesize:async(_l,t)=>t,play:async(a)=>{events.push(a);if(a==='first')await new Promise(r=>finish=r);},interrupt:()=>{events.push('stop');finish?.();}});
 q.setAuto(true);const a=q.enqueue('es','first',true),b=q.enqueue('ru','second',true);await tick();q.setAuto(false);
 assert.equal(await a,false);assert.equal(await b,false);assert.equal(await q.enqueue('ru','repeat'),true);assert.deepEqual(events,['first','stop','repeat']);
});
test('failed synthesis is reported and does not block subsequent messages',async()=>{
 let n=0;const errors=[];
 const q=new PlaybackQueue({synthesize:async()=>{if(++n===1)throw Error('bad');return 'ok';},play:async()=>{},onError:e=>errors.push(e.message)});
 assert.equal(await q.enqueue('es','bad'),false);assert.equal(await q.enqueue('ru','ok'),true);assert.deepEqual(errors,['bad']);
});
