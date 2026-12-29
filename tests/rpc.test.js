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
 assert.equal(await a,'old result');await assert.rejects(b,/cleared/);assert.equal(await next,'fresh');assert.equal(calls,2);
});
