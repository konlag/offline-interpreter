import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeTranscript,exportBeforeClear} from '../src/transcript.js';

const first=new Date(2026,11,29,7,1,2,3).getTime();
const last=new Date(2026,11,29,7,2,3,4).getTime();
const turns=[
 {source:'ru',text:'Привет!',translation:'Hola!',timestamp:first},
 {source:'es',text:'Como estas?',translation:'Как дела?',timestamp:last}
];

test('exports every chronological original followed by its translation in UTF-8',()=>{
 const file=makeTranscript(turns,'[unavailable]');
 assert.equal(file.name,'2026-12-29_07-02-03-004.txt');
 assert.equal(file.text,'Привет!\nHola!\n-----\nComo estas?\nКак дела?\n-----\n');
 assert.deepEqual(new TextDecoder().decode(new TextEncoder().encode(file.text)),file.text);
});

test('no empty transcript file',()=>{
 assert.equal(makeTranscript([],''),null);
});

test('failed translation preserves original without exporting diagnostic error',()=>{
 assert.equal(makeTranscript([{...turns[0],translation:'network error',translationError:true}],'[unavailable]').text,'Привет!\n[unavailable]\n-----\n');
});

test('does not clear until export write finishes',async()=>{
 let finish;let cleared=false;
 const writing=exportBeforeClear(turns,'',()=>new Promise(resolve=>{finish=resolve}),()=>{cleared=true;});
 assert.equal(cleared,false);
 finish({name:'saved.txt'});
 assert.deepEqual(await writing,{name:'saved.txt'});
 assert.equal(cleared,true);
});

test('write failure preserves the conversation',async()=>{
 let cleared=false;
 await assert.rejects(exportBeforeClear(turns,'',async()=>{throw Error('disk full')},()=>{cleared=true;}),/disk full/);
 assert.equal(cleared,false);
});

test('empty conversation clears without writing',async()=>{
 let cleared=false;
 await exportBeforeClear([],'',()=>assert.fail('empty write'),()=>{cleared=true;});
 assert.equal(cleared,true);
});
