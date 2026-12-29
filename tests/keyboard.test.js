import test from 'node:test';import assert from 'node:assert/strict';
import {keyboardRows,editText} from '../src/keyboard.js';
const characters=(language,mode='letters',shift='off')=>keyboardRows(language,mode,shift).flat().filter(k=>!k.action).map(k=>k.value);
test('all three layouts include their language-specific alphabet',()=>{
 for(const c of 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя')assert.ok(characters('ru').includes(c),c);
 for(const c of 'abcdefghijklmnopqrstuvwxyzñáéíóúü¿¡')assert.ok(characters('es').includes(c),c);
 for(const c of 'abcdefghijklmnopqrstuvwxyz')assert.ok(characters('en').includes(c),c);
 assert.ok(characters('es','letters','once').includes('Ñ'));
 assert.ok(characters('ru','letters','locked').includes('Ё'));
});
test('numbers, punctuation and control keys are available without network',()=>{
 for(const c of '0123456789!?,.¿¡@#')assert.ok(characters('es','symbols').includes(c),c);
 for(const kind of ['mode','space','left','right','send','close','backspace'])assert.ok(keyboardRows('en').flat().some(k=>k.action===kind),kind);
});
test('insertions replace an existing selected range and preserve the caret',()=>{
 assert.deepEqual(editText('Hla',1,1,'insert','o'),{value:'Hola',start:2,end:2});
 assert.deepEqual(editText('Hola',1,3,'insert','é'),{value:'Héa',start:2,end:2});
});
test('backspace, cursor movement and Unicode graphemes work',()=>{
 assert.deepEqual(editText('Привет',6,6,'backspace'),{value:'Приве',start:5,end:5});
 assert.deepEqual(editText('¡Hola!',1,5,'backspace'),{value:'¡!',start:1,end:1});
 assert.deepEqual(editText('a🙂',3,3,'backspace'),{value:'a',start:1,end:1});
 assert.deepEqual(editText('a\u0301',2,2,'backspace'),{value:'',start:0,end:0});
 assert.deepEqual(editText('Hola',1,3,'left'),{value:'Hola',start:1,end:1});
 assert.deepEqual(editText('Hola',1,3,'right'),{value:'Hola',start:3,end:3});
});
