import test from 'node:test';import assert from 'node:assert/strict';
import {emptyTranscript,applyAsrEvents,transcriptText} from '../src/live.js';
import {Segmenter,resample,joinPcm} from '../src/audio.js';
const w=text=>({text});
test('live updates replace partial text without duplicating committed words',()=>{
 const s=emptyTranscript();
 applyAsrEvents(s,[{type:'partial',open:[w('Hola')],tail:[w('mu')]}]);assert.equal(transcriptText(s),'Hola mu');
 applyAsrEvents(s,[{type:'commit',words:[w('Hola,')]},{type:'partial',open:[w('muchas')],tail:[]}]);assert.equal(transcriptText(s),'Hola, muchas');
 applyAsrEvents(s,[{type:'commit',words:[w('muchas'),w('gracias.')]}]);assert.equal(transcriptText(s,true),'Hola, muchas gracias.');
});
test('chunks arrive before pause, and discard never emits old speech',()=>{
 const events=[];const s=new Segmenter(16000,(pcm,id)=>events.push(['chunk',id,pcm.length]),(pcm,id)=>events.push(['end',id,pcm.length]));
 const voice=new Float32Array(1600).fill(.1),silence=new Float32Array(1600);
 for(let i=0;i<6;i++)s.push(voice);
 assert.ok(events.some(e=>e[0]==='chunk'));assert.ok(!events.some(e=>e[0]==='end'));
 s.discard();const first=events.length;for(let i=0;i<8;i++)s.push(silence);assert.equal(events.length,first);
 for(let i=0;i<5;i++)s.push(voice);for(let i=0;i<8;i++)s.push(silence);
 assert.ok(events.some(e=>e[0]==='end'&&e[1]===2));
});

test('48 kHz fallback resampler rejects out-of-band frequencies rather than aliasing into speech',()=>{
 const n=48000,sine=(hz)=>Float32Array.from({length:n},(_,i)=>Math.sin(2*Math.PI*hz*i/48000));
 const rms=a=>Math.sqrt(a.slice(150,-150).reduce((sum,v)=>sum+v*v,0)/(a.length-300));
 const speech=resample(sine(1000),48000),noise=resample(sine(12000),48000);
 assert.equal(speech.length,16000);assert.ok(rms(speech)>.65);assert.ok(rms(noise)<.01);
 const at44100=resample(new Float32Array(44100).fill(.5),44100);
 assert.equal(at44100.length,16000);assert.ok(at44100.every(x=>Math.abs(x-.5)<.001));
});
test('microphone pre-roll retains quiet initial phonemes before activation',()=>{
 let captured=[];
 const s=new Segmenter(16000,(pcm)=>captured.push(pcm),(pcm)=>{});
 for(let i=0;i<7;i++)s.push(new Float32Array(1600).fill(.004));
 for(let i=0;i<5;i++)s.push(new Float32Array(1600).fill(.02));
 s.finish();
 const all=joinPcm(captured);
 assert.ok(all.slice(0,6400).every(x=>Math.abs(x-.004)<1e-5));
 assert.ok(all.some(x=>x>.015));
});
