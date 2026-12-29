import test from 'node:test';import assert from 'node:assert/strict';
import {emptyTranscript,applyAsrEvents,transcriptText,selectLiveLanguage} from '../src/live.js';
import {Segmenter} from '../src/audio.js';
const w=text=>({text});
test('live updates replace partial text without duplicating committed words',()=>{
 const s=emptyTranscript();
 applyAsrEvents(s,[{type:'partial',open:[w('Hola')],tail:[w('mu')]}]);assert.equal(transcriptText(s),'Hola mu');
 applyAsrEvents(s,[{type:'commit',words:[w('Hola,')]},{type:'partial',open:[w('muchas')],tail:[]}]);assert.equal(transcriptText(s),'Hola, muchas');
 applyAsrEvents(s,[{type:'commit',words:[w('muchas'),w('gracias.')]}]);assert.equal(transcriptText(s,true),'Hola, muchas gracias.');
});
test('language can be corrected while speaking but weak guesses do not flip it',()=>{assert.equal(selectLiveLanguage(null,{lang:'ru',confidence:.5}),'ru');assert.equal(selectLiveLanguage('ru',{lang:'es',confidence:.51}),'ru');assert.equal(selectLiveLanguage('ru',{lang:'es',confidence:.85}),'es');});
test('chunks arrive before pause, and discard never emits old speech',()=>{
 const events=[];const s=new Segmenter(16000,(pcm,id)=>events.push(['chunk',id,pcm.length]),(pcm,id)=>events.push(['end',id,pcm.length]));
 const voice=new Float32Array(1600).fill(.1),silence=new Float32Array(1600);
 for(let i=0;i<6;i++)s.push(voice);
 assert.ok(events.some(e=>e[0]==='chunk'));assert.ok(!events.some(e=>e[0]==='end'));
 s.discard();const first=events.length;for(let i=0;i<8;i++)s.push(silence);assert.equal(events.length,first);
 for(let i=0;i<5;i++)s.push(voice);for(let i=0;i<8;i++)s.push(silence);
 assert.ok(events.some(e=>e[0]==='end'&&e[1]===2));
});
