import {test} from 'node:test';import assert from 'node:assert/strict';
import {bloomAdd,bloomHas,normalizeWord,assessText,lexicalChoice} from '../src/lexicon.js';
const words={ru:new Set(['мой','вы','че','привет','как','дела','хорошо','спасибо','большое','мучает','грация','с']),es:new Set(['muy','bien','muchas','gracias','hola','cómo','estás','me','llevaría','para','mí','empleados','de','nuevos']),en:new Set(['hello','thank','you'])};
const result=(lang,text)=>({lang,text,evidence:assessText(text,lang,w=>words[lang].has(w))});
test('Bloom membership retains normalized words without massive runtime dictionaries',()=>{
 const bits=new Uint8Array(1024);
 for(const w of ['мой','всё','Hola','gracias'])bloomAdd(bits,normalizeWord(w,w==='мой'||w==='всё'?'ru':'es'));
 assert.ok(bloomHas(bits,'мой'));assert.ok(bloomHas(bits,'все'));assert.ok(bloomHas(bits,'hola'));
 assert.equal(bloomHas(bits,'бьен'),false);
});
test('user example: Ukrainian-dominant audio cannot force Russian phonetic gibberish',()=>{
 const scores={ru:.03,es:.01},a=[result('ru','Мой бьен.'),result('es','Muy bien.')];
 assert.equal(lexicalChoice(a,null,{scores})?.lang,'es');
 assert.equal(lexicalChoice([result('ru','Вы чё, Грасис?'),result('es','Muchas gracias.')],'ru',{scores})?.lang,'es');
});
test('genuinely Russian phrase with Ukrainian-biased acoustic classification is preserved by text evidence',()=>{
 const a=[result('ru','Хорошо, большое спасибо.'),result('es','Harshower Show es pasiva.')];
 assert.equal(lexicalChoice(a,null,{scores:{ru:.06,es:.01}})?.lang,'ru');
});
test('both natural alternatives with no direct evidence, or both nonsense, do not produce a forced translation',()=>{
 assert.equal(lexicalChoice([result('ru','Привет, как дела?'),result('es','Hola, ¿cómo estás?')],null,{scores:{ru:.01,es:.02}}),null);
 assert.equal(lexicalChoice([result('ru','Бьяк грасис'),result('es','Moodyan')],null,{scores:{ru:.08,es:.05}}),null);
});
test('strong direct speech can retain unfamiliar vocabulary when no compelling alternate exists',()=>{
 assert.equal(lexicalChoice([result('ru','Привет, Константин!'),result('es','Privet Constantine')],'ru',{strong:true,lang:'ru',scores:{ru:.92,es:.001}})?.lang,'ru');
});
test('two equally natural transcripts are settled by the sound, not dropped',()=>{
 const a=[result('ru','Мучает грация с.'),result('es','Muchas gracias.')];
 assert.equal(lexicalChoice(a,'es',{leaning:'es',scores:{ru:.001,es:.14}})?.lang,'es');
 assert.equal(lexicalChoice(a,null,{leaning:'ru',scores:{ru:.2,es:.001}})?.lang,'ru');
});
test('a sentence invented by the other decoder cannot overrule clear sound',()=>{
 // Noisy Russian: the Russian decoder stayed silent, the Spanish one did not.
 const a=[result('ru',''),result('es','Me llevaría para mí.')];
 assert.equal(lexicalChoice(a,'ru',{leaning:'ru',scores:{ru:.40,es:.01}}),null);
 assert.equal(lexicalChoice(a,'ru',{strong:true,lang:'ru',leaning:'ru',scores:{ru:.69,es:.001}}),null);
 // Accented Spanish leans to Russian too, but only faintly.
 assert.equal(lexicalChoice([result('ru','Мучес грасьяс'),result('es','Muchas gracias.')],'ru',{leaning:'ru',scores:{ru:.07,es:.004}})?.lang,'es');
});
test('a phrase opened on strong evidence keeps foreign names unless the sound moved on',()=>{
 const a=[result('ru','Нуэвос эмплеадос'),result('es','Nuevos empleados de Cranfield University.')];
 const weak={leaning:null,scores:{ru:.001,es:.02}};
 assert.equal(lexicalChoice(a,'es',{...weak,supported:true})?.lang,'es');
 assert.equal(lexicalChoice([a[0],result('es','Cranfield University empleados')],'es',weak),null);
 assert.equal(lexicalChoice(a,'es',{leaning:'ru',scores:{ru:.4,es:.02},supported:true}),null);
});
