import test from 'node:test';import assert from 'node:assert/strict';
import {ForegroundLifecycle,withDeadline} from '../src/lifecycle.js';
import {Microphone} from '../src/audio.js';
import {AudioPlayback} from '../src/playback.js';

test('native/document events coalesce and never resume while still hidden',()=>{
 const events=[],life=new ForegroundLifecycle(a=>events.push(a));
 life.setVisible(false);life.setNativeActive(false);life.setNativeActive(true);
 assert.deepEqual(events,[false]);life.setVisible(true);life.setVisible(true);
 life.setNativeActive(false);life.setVisible(false);life.setVisible(true);
 assert.deepEqual(events,[false,true,false]);life.setNativeActive(true);
 assert.deepEqual(events,[false,true,false,true]);
});
test('audio operation deadline clears a forever-pending audio promise',async()=>{
 await assert.rejects(withDeadline(new Promise(()=>{}),5,'audio timeout'),/audio timeout/);
});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {resolve,promise};};
class FakeTrack extends EventTarget{constructor(){super();this.readyState='live';this.stops=0;}stop(){this.readyState='ended';this.stops++;}}
const stream=t=>({getTracks:()=>[t]});
const node=()=>({connect(){},disconnect(){},gain:{value:1}});
class FakeAudio {
 constructor(){this.sampleRate=16000;this.state='suspended';this.destination=node();this.closed=0;}
 async resume(){this.state='running';}
 close(){this.closed++;this.state='closed';return new Promise(()=>{});} // broken WebView close
 createMediaStreamSource(){return node();}createScriptProcessor(){return node();}createGain(){return node();}
 createBuffer(){return {copyToChannel(){}};}createBufferSource(){return {...node(),start(){},stop(){}};}
}
function audioGlobals(t,getUserMedia,Audio=FakeAudio){
 const prev=Object.getOwnPropertyDescriptor(globalThis,'navigator'),old=globalThis.AudioContext;
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getUserMedia}}});
 globalThis.AudioContext=Audio;
 t.after(()=>{if(prev)Object.defineProperty(globalThis,'navigator',prev);else delete globalThis.navigator;globalThis.AudioContext=old;});
}
test('late microphone permission after background is closed, not used by new capture',async t=>{
 const old=deferred(),a=new FakeTrack(),b=new FakeTrack();let n=0;
 audioGlobals(t,()=>++n===1?old.promise:Promise.resolve(stream(b)));
 const mic=new Microphone(),first=mic.start(()=>{},()=>{});
 mic.stop(false);
 assert.equal(await mic.start(()=>{},()=>{}),true);
 old.resolve(stream(a));assert.equal(await first,false);
 assert.equal(a.stops,1);assert.equal(b.readyState,'live');assert.equal(mic.stream.getTracks()[0],b);
 const ctx=mic.ctx;mic.stop(false);assert.equal(b.stops,1);assert.equal(ctx.closed,1);
 assert.equal(mic.stream,null);assert.equal(mic.ctx,null);
});
test('suspended context can be cancelled before resume finishes, fresh context stays owned',async t=>{
 const pending=deferred(),a=new FakeTrack(),b=new FakeTrack();let n=0,contexts=0;
 class Audio extends FakeAudio{
  constructor(){super();this.id=++contexts;}
  async resume(){if(this.id===1)await pending.promise;this.state='running';}
 }
 audioGlobals(t,()=>Promise.resolve(stream(++n===1?a:b)),Audio);
 const mic=new Microphone(),first=mic.start(()=>{},()=>{});await new Promise(r=>setTimeout(r,0));
 const old=mic.ctx;mic.stop(false);assert.equal(old.closed,1);
 assert.equal(await mic.start(()=>{},()=>{}),true);
 pending.resolve();assert.equal(await first,false);assert.equal(mic.ctx.id,2);
 assert.equal(a.stops,1);assert.equal(b.readyState,'live');mic.stop(false);
});
test('stopping suspended playback settles the promise even when onended never fires',async t=>{
 audioGlobals(t,()=>Promise.resolve(null));
 const playing=[],p=new AudioPlayback(value=>playing.push(value));
 const first=p.play({samples:new Float32Array(16),sampleRate:16000});
 await new Promise(r=>setTimeout(r,0));assert.deepEqual(playing,[true]);
 const old=p.context;old.state='suspended';p.close();
 await first;assert.equal(old.closed,1);assert.deepEqual(playing,[true,false]);
 const second=p.play({samples:new Float32Array(16),sampleRate:16000});
 await new Promise(r=>setTimeout(r,0));assert.notEqual(p.context,old);
 p.stop();await second;assert.deepEqual(playing,[true,false,true,false]);
});
