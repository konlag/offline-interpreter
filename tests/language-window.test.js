import test from 'node:test';
import assert from 'node:assert/strict';
import {LanguageWindow} from '../src/language-window.js';
const pcm=(n,v)=>new Float32Array(n).fill(v);
function fixture(classify){
 const events=[];
 const worker=new LanguageWindow({minSamples:4,maxSamples:8,classify,
  accept:async(lang,audio)=>events.push(['accept',lang,[...audio]]),
  finish:async()=>events.push(['finish']),
  unknown:async(audio)=>events.push(['unknown',[...audio]])});
 return {worker,events};
}
test('alternating speakers without an energy pause never inherit earlier language',async()=>{
 const {worker,events}=fixture(audio=>({lang:audio[0]===1?'ru':'es',confidence:.95,speech:true}));
 for(let i=0;i<20;i++)await worker.push(pcm(4,i%2+1));
 await worker.push(null,true);
 const accepted=events.filter(e=>e[0]==='accept');
 assert.deepEqual(accepted.map(e=>e[1]),Array.from({length:20},(_,i)=>i%2?'es':'ru'));
 assert.equal(events.filter(e=>e[0]==='finish').length,20);
 assert.ok(accepted.every(e=>e[2].every(v=>v===(e[1]==='ru'?1:2))));
});
test('uncertain full window does not become text in previous language',async()=>{
 const {worker,events}=fixture(audio=>audio[0]===1?{lang:'ru',confidence:.95,speech:true}:{lang:null,confidence:.2,speech:true});
 await worker.push(pcm(4,1));await worker.push(pcm(4,2));await worker.push(pcm(4,2));await worker.push(null,true);
 assert.deepEqual(events,[['accept','ru',[1,1,1,1]],['finish'],['unknown',[2,2,2,2,2,2,2,2]]]);
});
test('non-speech ends old language even if background sound prevented energy pause',async()=>{
 const {worker,events}=fixture(audio=>audio[0]===0?{lang:null,confidence:0,speech:false}:{lang:audio[0]===1?'ru':'es',confidence:.95,speech:true});
 await worker.push(pcm(4,1));await worker.push(pcm(4,0));await worker.push(pcm(4,2));await worker.push(null,true);
 assert.deepEqual(events.map(e=>e.slice(0,2)),[['accept','ru'],['finish'],['accept','es'],['finish']]);
});
test('final short phrase is independently classified and flushed',async()=>{
 const {worker,events}=fixture(()=>({lang:'es',confidence:.95,speech:true}));
 await worker.push(pcm(2,2));assert.equal(events.length,0);await worker.push(null,true);
 assert.deepEqual(events,[['accept','es',[2,2]],['finish']]);
});
