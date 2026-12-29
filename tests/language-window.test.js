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
test('a weak contradictory language never feeds or finalizes the old draft until confirmed',async()=>{
 const {worker,events}=fixture(audio=>({lang:audio[0]===1?'ru':'es',confidence:audio[0]===1?.95:.49,speech:true}));
 await worker.push(pcm(4,1));
 await worker.push(pcm(4,2));
 assert.equal(worker.lang,'ru');
 assert.deepEqual(events,[['accept','ru',[1,1,1,1]]]);
 // Two consistent weak decisions with more pending audio confirm
 // the new language instead of feeding it to the previous owner.
 await worker.push(pcm(4,2));await worker.push(null,true);
 assert.deepEqual(events,[['accept','ru',[1,1,1,1]],['finish'],['accept','es',[2,2,2,2,2,2,2,2]],['finish']]);
});
test('a single weak contradictory final fragment is not forced into the old language',async()=>{
 const {worker,events}=fixture(audio=>({lang:audio[0]===1?'ru':'es',confidence:audio[0]===1?.95:.49,speech:true}));
 await worker.push(pcm(4,1));await worker.push(pcm(2,2),true);
 assert.deepEqual(events,[['accept','ru',[1,1,1,1]],['finish'],['unknown',[2,2]]]);
});
test('routing owner clears before async finalization, even when finalization throws',async()=>{
 let worker;
 worker=new LanguageWindow({minSamples:4,maxSamples:8,classify:()=>({lang:'ru',confidence:1,speech:true}),accept:async()=>{},finish:async()=>{assert.equal(worker.lang,null);throw Error('finish failed')},unknown:async()=>{}});
 await worker.push(pcm(4,1));await assert.rejects(worker.push(null,true),/finish failed/);assert.equal(worker.lang,null);
});
test('finishing without new audio is not a second language confirmation',async()=>{
 const {worker,events}=fixture(audio=>({lang:audio[0]===1?'ru':'es',confidence:audio[0]===1?.95:.49,speech:true}));
 await worker.push(pcm(4,1));await worker.push(pcm(4,2));
 await worker.push(null,true);
 assert.deepEqual(events,[['accept','ru',[1,1,1,1]],['finish'],['unknown',[2,2,2,2]]]);
});
test('a short low-confidence opposite-language candidate is kept uncertain, not decoded in the old session',async()=>{
 const {worker,events}=fixture(audio=>audio[0]===1?{lang:'ru',candidate:'ru',confidence:.95,speech:true}:{lang:null,candidate:'es',confidence:.046,speech:true});
 await worker.push(pcm(4,1));await worker.push(pcm(2,2),true);
 assert.deepEqual(events,[['accept','ru',[1,1,1,1]],['finish'],['unknown',[2,2]]]);
});

test('unknown windows are discarded and following speech keeps correct routing without manual intervention',async()=>{
 const {worker,events}=fixture(audio=>({lang:audio[0]===1?'ru':audio[0]===2?'es':null,confidence:audio[0]===3?.12:.95,speech:true}));
 await worker.push(pcm(4,1));
 for(let i=0;i<3;i++){
  await worker.push(pcm(4,3));
  await worker.push(pcm(4,3));
  assert.equal(worker.samples,0);
  assert.equal(worker.lang,null);
 }
 await worker.push(pcm(4,2));
 await worker.push(pcm(4,1));
 await worker.push(null,true);
 assert.deepEqual(events.filter(e=>e[0]==='accept').map(e=>e[1]),['ru','es','ru']);
 assert.equal(events.filter(e=>e[0]==='unknown').length,3);
 assert.equal(events.filter(e=>e[0]==='finish').length,3);
 assert.equal(worker.lang,null);
});

test('a committed phrase resets language and reclassifies remaining audio before opening another session',async()=>{
 const events=[];
 const worker=new LanguageWindow({minSamples:4,maxSamples:8,
  classify:audio=>({lang:audio[0]===1?'ru':'es',confidence:.95,speech:true}),
  accept:async(lang,audio)=>{events.push(['accept',lang,[...audio]]);
   if(audio.length===8)return {closed:true,remainder:audio.slice(4)};
   return {closed:true,remainder:new Float32Array(0)};
  },finish:async()=>events.push(['finish']),unknown:async()=>{}});
 await worker.push(new Float32Array([1,1,1,1,2,2,2,2]));
 assert.equal(worker.lang,null);
 assert.deepEqual(events,[['accept','ru',[1,1,1,1,2,2,2,2]],['accept','es',[2,2,2,2]]]);
 await worker.push(pcm(4,2));
 assert.equal(worker.lang,null);
 assert.deepEqual(events.at(-1),['accept','es',[2,2,2,2]]);
 await worker.push(null,true);
 assert.equal(events.filter(e=>e[0]==='finish').length,0,'already committed sessions must not be finalized again');
});

test('confirmed correction moves the one provisional phrase and re-decodes its full audio without finalizing wrong text',async()=>{
 const events=[];
 const worker=new LanguageWindow({minSamples:4,maxSamples:8,
  classify:audio=>({lang:audio.length>4||audio[0]===2?'es':'ru',confidence:audio.length>4?.88:.75,speech:true}),
  accept:async(lang,audio)=>{events.push(['draft',lang,[...audio]])},
  finish:async(reason)=>events.push(['finish',reason]),
  discard:async(from,to)=>events.push(['discard',from,to]),unknown:async()=>{}});
 await worker.push(pcm(4,1));assert.equal(worker.lang,'ru');
 await worker.push(pcm(4,2));assert.equal(worker.lang,'es');
 assert.deepEqual(events,[['draft','ru',[1,1,1,1]],['discard','ru','es'],['draft','es',[1,1,1,1,2,2,2,2]]]);
 await worker.push(null,true);assert.equal(worker.lang,null);
 assert.deepEqual(events.at(-1),['finish','turn-end']);
});

test('a genuine switch between independently supported fragments preserves the earlier phrase',async()=>{
 const events=[];
 const worker=new LanguageWindow({minSamples:4,maxSamples:8,
  classify:audio=>({lang:audio[0]===1?'ru':'es',confidence:.95,speech:true}),
  accept:async(lang,audio)=>{events.push(['accept',lang,[...audio]])},
  finish:async(reason)=>events.push(['finish',reason]),
  discard:async()=>events.push(['discard']),unknown:async()=>{}});
 await worker.push(pcm(4,1));await worker.push(pcm(4,2));await worker.push(null,true);
 assert.deepEqual(events,[['accept','ru',[1,1,1,1]],['finish','language-switch'],['accept','es',[2,2,2,2]],['finish','turn-end']]);
});

test('uncertain short speech waits for more voiced evidence instead of clearing its onset at three seconds',async()=>{
 const events=[];
 const worker=new LanguageWindow({minSamples:4,maxSamples:8,
  classify:audio=>audio.length>=12?{lang:'es',confidence:.8,strong:true,usable:true,speech:true,speechSamples:32000}:{lang:null,confidence:.03,speech:true,speechSamples:8000},
  accept:async(lang,audio)=>{events.push(['accept',lang,[...audio]])},finish:async()=>events.push(['finish']),unknown:async()=>events.push(['unknown'])});
 await worker.push(pcm(4,2));await worker.push(pcm(4,2));
 assert.equal(events.length,0);assert.equal(worker.samples,8);
 await worker.push(pcm(4,2));await worker.push(null,true);
 assert.deepEqual(events,[['accept','es',Array(12).fill(2)],['finish']]);
});

test('long independently confident prior phrase is preserved even when the longer new phrase dominates the aggregate',async()=>{
 const events=[];
 const worker=new LanguageWindow({minSamples:24000,maxSamples:48000,
  classify:audio=>({lang:audio.length>24000||audio[0]===2?'es':'ru',confidence:.85,strong:true,usable:true,speech:true,speechSamples:audio.length}),
  accept:async(lang,audio)=>events.push(['accept',lang,audio.length]),
  finish:async(reason)=>events.push(['finish',reason]),discard:async()=>events.push(['discard']),unknown:async()=>{}});
 await worker.push(pcm(24000,1));await worker.push(pcm(24000,2));await worker.push(null,true);
 assert.deepEqual(events,[['accept','ru',24000],['finish','language-switch'],['accept','es',24000],['finish','turn-end']]);
});

// audio[0]: 1 = clear Russian, 2 = clear Spanish; other values are uncertain
// windows whose `leaning` the test chooses.
function leaningFixture(leaning){
 return fixture(audio=>audio[0]===1||audio[0]===2
  ?{lang:audio[0]===1?'ru':'es',candidate:audio[0]===1?'ru':'es',confidence:.95,strong:true,usable:true,leaning:audio[0]===1?'ru':'es',speech:true}
  :{lang:null,candidate:leaning??'ru',confidence:.05,strong:false,usable:false,leaning,speech:true});
}
test('uncertain sound that still favors the open phrase continues it at once',async()=>{
 const {worker,events}=leaningFixture('es');
 await worker.push(pcm(4,2));await worker.push(pcm(4,3));
 assert.deepEqual(events,[['accept','es',[2,2,2,2]],['accept','es',[3,3,3,3]]]);
 await worker.push(pcm(2,3),true);
 assert.deepEqual(events.slice(2),[['accept','es',[3,3]],['finish']]);
});
test('a whole window without evidence for either language continues the phrase only if its text confirms it',async()=>{
 for(const confirmed of [true,false]){
  const {worker,events}=leaningFixture(null),asked=[];
  worker.confirm=async(lang,audio)=>{asked.push([lang,audio.length]);return confirmed;};
  await worker.push(pcm(4,2));await worker.push(pcm(4,3));
  assert.equal(events.length,1);assert.equal(worker.samples,4);
  await worker.push(pcm(4,3));
  assert.deepEqual(asked,[['es',8]]);
  assert.deepEqual(events.slice(1),confirmed?[['accept','es',Array(8).fill(3)]]:[['finish'],['unknown',Array(8).fill(3)]]);
 }
});
test('a short tail without evidence is not cut off the phrase, nor does it cost a decode',async()=>{
 // The last syllable of "autobús" scored es=0.01 ru=0.03.
 const {worker,events}=leaningFixture(null);
 worker.confirm=async()=>assert.fail('a short tail needs no text check');
 await worker.push(pcm(4,2));await worker.push(pcm(2,3),true);
 assert.deepEqual(events,[['accept','es',[2,2,2,2]],['accept','es',[3,3]],['finish']]);
});
test('uncertain sound that favors the other language never joins the open phrase',async()=>{
 const {worker,events}=leaningFixture('ru');
 await worker.push(pcm(4,2));await worker.push(pcm(4,3));await worker.push(pcm(4,3));await worker.push(null,true);
 assert.deepEqual(events,[['accept','es',[2,2,2,2]],['finish'],['unknown',Array(8).fill(3)]]);
});
test('uncertain sound cannot open a phrase by leaning alone',async()=>{
 for(const leaning of ['es',null]){
  const {worker,events}=leaningFixture(leaning);
  await worker.push(pcm(4,3));await worker.push(pcm(4,3));await worker.push(null,true);
  assert.deepEqual(events,[['unknown',Array(8).fill(3)]]);
 }
});
test('a short earlier sentence that only leans to its language is not re-decoded as the reply',async()=>{
 const events=[],es={lang:'es',confidence:.35,strong:false,decisive:true,usable:true,leaning:'es',speech:true,speechSamples:20000};
 const ru={lang:'ru',confidence:.9,strong:true,usable:true,leaning:'ru',speech:true,speechSamples:24000};
 const worker=new LanguageWindow({minSamples:24000,maxSamples:48000,
  classify:audio=>audio.length>24000?{...ru,confidence:.63,speechSamples:44000}:audio[0]===2?es:ru,
  accept:async(lang,audio)=>events.push(['accept',lang,audio.length]),
  finish:async(reason)=>events.push(['finish',reason]),discard:async()=>events.push(['discard']),unknown:async()=>{}});
 await worker.push(pcm(24000,2));await worker.push(pcm(24000,1));await worker.push(null,true);
 assert.deepEqual(events,[['accept','es',24000],['finish','language-switch'],['accept','ru',24000],['finish','turn-end']]);
});
