import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decideLanguage,shouldVerifyUnknown} from '../src/language-id.js';
const names=['ru','es','no','ca','other','uk','uz'];
const pick=(raw,restricted,samples)=>decideLanguage(names,raw,restricted,['ru','es'],samples);
test('user diagnostic: uk 0.75 was added to ru 0.78, never a direct Russian classification',()=>{
 const d=pick([.03,.01,0,0,.21,.75,0],[.78,.01,0,0,.21,0,0],17600);
 assert.equal(d.top,'uk');assert.equal(d.lang,null);assert.equal(d.strong,false);assert.equal(d.relatedScores.ru,.78);
 assert.equal(shouldVerifyUnknown(d),true);
});
test('clipped Spanish near-zero probabilities do not open a decoder or trigger fallback',()=>{
 const d=pick([.011,.021,.133,.06,.3,.03,.12],[.03,.021,0,0,.949,0,0],7760);
 assert.equal(d.lang,null);assert.equal(shouldVerifyUnknown(d),false);
});
test('complete short Spanish phrases can use direct but weak evidence',()=>{
 for(const es of [.389,.222,.193]){
  const d=pick([.002,es,.333,.05,.05,0,0],[.002,es,0,0,1-es-.002,0,0],12000);
  assert.equal(d.lang,'es');assert.equal(d.strong,false);assert.equal(d.usable,true);
 }
});
test('strong direct language must be separated from the other selected language',()=>{
 assert.equal(pick([.75,.05,0,0,.2,0,0],[.75,.05,0,0,.2,0,0],24000).strong,true);
 assert.equal(pick([.55,.44,0,0,.01,0,0],[.55,.44,0,0,.01,0,0],24000).lang,null);
});
test('strong unsupported class is not remapped; direct evidence remains weak',()=>{
 const d=pick([.053,.023,.08,0,.05,.135,0],[.206,.023,0,0,.771,0,0],17872);
 assert.equal(d.lang,null);assert.equal(shouldVerifyUnknown(d),true);
 assert.equal(pick([.02,.2,0,.75,.03,0,0],[.02,.2,0,0,.78,0,0],16000).lang,null);
});
test('a third language on top still leaves a leaning inside the selected pair',()=>{
 // "¿Cómo está usted?" after an accepted "Hola, buenos días.": it was dropped.
 const d=pick([.001,.05,.17,.1,.1,.02,.02],[.021,.05,0,0,.929,0,0],19000);
 assert.equal(d.top,'no');assert.equal(d.lang,null);assert.equal(d.leaning,'es');
});
test('neither a remapped sister language nor near-zero evidence creates a leaning',()=>{
 assert.equal(pick([.03,.01,0,0,.21,.75,0],[.78,.01,0,0,.21,0,0],17600).leaning,null);
 assert.equal(pick([.001,.009,.4,0,.5,0,0],[.001,.009,0,0,.99,0,0],24000).leaning,null);
});
test('a second of speech that faintly favors one language is still worth a second opinion',()=>{
 const raw=[.005,.03,.3,.1,.4,.02,.1],restricted=[.025,.03,0,0,.945,0,0];
 assert.equal(shouldVerifyUnknown(pick(raw,restricted,24000)),true);
 assert.equal(shouldVerifyUnknown(pick(raw,restricted,8000)),false);
 assert.equal(shouldVerifyUnknown(pick([.002,.006,.6,.1,.2,0,.1],[.002,.006,0,0,.992,0,0],48000)),false);
 // An echoing pause: es=0.01 ru=0.01, where the Russian decoder invented a phrase.
 assert.equal(shouldVerifyUnknown(pick([.012,.012,.12,.1,.4,.02,.1],[.032,.012,0,0,.956,0,0],22000)),false);
});
