import {test} from 'node:test';import assert from 'node:assert/strict';
import {bloomAdd,bloomHas,normalizeWord,assessText,lexicalChoice} from '../src/lexicon.js';
const words={ru:new Set(['мой','вы','че','привет','как','дела','хорошо','спасибо','большое']),es:new Set(['muy','bien','muchas','gracias','hola','cómo','estás']),en:new Set(['hello','thank','you'])};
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
