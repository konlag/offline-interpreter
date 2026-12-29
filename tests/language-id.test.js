import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decideLanguage} from '../src/language-id.js';
const names=['ru','es','no','ca','other','uk'];
const pick=(raw,restricted,samples)=>decideLanguage(names,raw,restricted,['ru','es'],samples);
test('reproduced clipped Spanish ru 0.03 remains unknown, not a forced Russian session',()=>{
 const d=pick([.011,.021,.133,.06,.3,.03],[.03,.021,0,0,.949,0],7760);
 assert.equal(d.candidate,'ru');assert.equal(d.lang,null);assert.equal(d.usable,false);
});
test('whole short Spanish phrase with low global but decisive pair evidence is usable only as weak evidence',()=>{
 for(const [ru,es,other] of [[.016,.389,.104],[.002,.222,.333],[0,.193,.675]]){
  const d=pick([ru,es,other,.05,.05,0],[ru,es,0,0,1-ru-es,0],12000);
  assert.equal(d.lang,'es');assert.equal(d.strong,false);assert.equal(d.usable,true);
 }
});
test('strong selected language must be separated from the other selected language',()=>{
 assert.equal(pick([.75,.05,0,0,.2,0],[.75,.05,0,0,.2,0],24000).strong,true);
 assert.equal(pick([.55,.44,0,0,.01,0],[.55,.44,0,0,.01,0],24000).lang,null);
});
test('a very strong unsupported or other class and too little speech cannot force a weak candidate',()=>{
 assert.equal(pick([.02,.2,0,.75,.03,0],[.02,.2,0,0,.78,0],16000).lang,null);
 assert.equal(pick([.02,.3,0,0,.68,0],[.02,.3,0,0,.68,0],16000).lang,null);
 assert.equal(pick([0,.25,.3,0,.45,0],[0,.25,0,0,.75,0],3000).lang,null);
});

test('weak scores on long or unrelated speech are not promoted; Slavic evidence may support complete short Russian',()=>{
 assert.equal(pick([.27,.01,0,.1,.6,0],[.27,.01,0,0,.72,0],32000).lang,null);
 assert.equal(pick([.03,.01,.4,.1,.3,.1],[.27,.01,0,0,.72,0],16000).lang,null);
 const d=pick([.053,.023,.08,0,.05,.135],[.206,.023,0,0,.771,0],17872);
 assert.equal(d.lang,'ru');assert.equal(d.strong,false);
});
