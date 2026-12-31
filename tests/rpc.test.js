import test from 'node:test';import assert from 'node:assert/strict';
import {TranslationRouter} from '../src/rpc.js';
test('alternating languages use fresh worker and correct direction',async()=>{
 const events=[];
 const router=new TranslationRouter(()=>({call:async(type,{from,to,text})=>{events.push(from+'-'+to);return text+' '+to;},reset:()=>events.push('reset')}));
 assert.equal(await router.translate('ru','es','Привет'),'Привет es');
 assert.equal(await router.translate('es','ru','Hola'),'Hola ru');
 assert.equal(await router.translate('ru','es','Спасибо'),'Спасибо es');
 assert.deepEqual(events,['ru-es','reset','es-ru','reset','ru-es']);
});
test('a failed translation does not block the next phrase',async()=>{
 let n=0;const router=new TranslationRouter(()=>({call:async()=>{if(++n===1)throw Error('failed');return 'ok';},reset(){}}));
 await assert.rejects(router.translate('ru','es','x'));assert.equal(await router.translate('es','ru','y'),'ok');
});
test('clearing cancels queued translation without affecting the next conversation',async()=>{
 let resolve;const first=new Promise(r=>resolve=r);let calls=0;
 const router=new TranslationRouter(()=>({call:async()=>{calls++;return calls===1?first:'fresh';},reset(){}}));
 const a=router.translate('ru','es','old');const b=router.translate('es','ru','queued');await new Promise(r=>setTimeout(r,0));
 router.reset();const next=router.translate('ru','es','new');resolve('old result');
 await assert.rejects(a,/cleared/);await assert.rejects(b,/cleared/);assert.equal(await next,'fresh');assert.equal(calls,2);
});

test('background cancels the stalled worker, queues originals, and resumes in order on new workers',async()=>{
 let rejectFirst,workers=0;const events=[];
 const router=new TranslationRouter(()=>{
  const id=++workers;
  return {call:async(type,{text})=>{events.push([id,text]);if(id===1)return new Promise((_,reject)=>rejectFirst=reject);return text+' translated';},reset(){if(id===1)rejectFirst?.(Error('suspended'));}};
 });
 const first=router.translate('ru','es','one'),second=router.translate('es','ru','two');
 await new Promise(r=>setTimeout(r,0));
 router.suspend();router.suspend();
 await new Promise(r=>setTimeout(r,0));
 assert.deepEqual(events,[[1,'one']]);
 router.resume();router.resume();
 assert.equal(await first,'one translated');assert.equal(await second,'two translated');
 assert.deepEqual(events,[[1,'one'],[2,'one'],[3,'two']]);
});

test('a conversation cleared in background cannot replay old queued translations',async()=>{
 let calls=0;const router=new TranslationRouter(()=>({call:async()=>++calls,reset(){}}));
 router.suspend();const old=router.translate('ru','es','old');
 await new Promise(r=>setTimeout(r,0));router.reset();
 await assert.rejects(old,/cleared/);
 const fresh=router.translate('es','ru','new');router.resume();
 assert.equal(await fresh,1);
});

test('a timed-out engine worker is terminated and a subsequent request starts a new one',async()=>{
 const {EngineRPC}=await import('../src/rpc.js');let created=0,terminated=0;
 const rpc=new EngineRPC(()=>{
  const serial=++created;
  return {postMessage(d){if(serial>1)queueMicrotask(()=>this.onmessage({data:{id:d.id,result:'recovered'}}));},terminate(){terminated++;}};
 });
 await assert.rejects(rpc.call('prepare',{},[],10),/Engine timeout/);
 assert.equal(terminated,1);
 assert.equal(await rpc.call('prepare',{},[],100),'recovered');
 assert.equal(created,2);rpc.reset();
});
test('translation retries an expired local inference once on a new worker',async()=>{
 let created=0;const router=new TranslationRouter(()=>{
  const serial=++created;
  return {async call(){if(serial===1)throw Error('Engine timeout');return 'local result';},reset(){}};
 });
 assert.equal(await router.translate('ru','es','test'),'local result');
 assert.equal(created,2);
});
