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
