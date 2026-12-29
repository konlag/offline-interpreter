// TinyLID returns probabilities across all 78 classes. Restricting the
// candidates does not turn these into a calibrated two-language posterior:
// the "other" class remains and related languages can contribute mass.
// Accept shorter phrases only with both absolute evidence and separation.
export function decideLanguage(names,raw,restricted,selected,speechSamples){
 const scores=selected.map(lang=>({lang,prob:restricted[names.indexOf(lang)]??0})).sort((a,b)=>b.prob-a.prob);
 const winner=scores[0]??{lang:null,prob:0},runner=scores[1]?.prob??0;
 const confidence=Number.isFinite(winner.prob)?winner.prob:0;
 const gap=confidence-runner,relative=confidence+runner>0?confidence/(confidence+runner):0;
 let top=null,topConfidence=0;
 for(let i=0;i<names.length;i++)if(raw[i]>topConfidence){top=names[i];topConfidence=raw[i];}
 const seconds=speechSamples/16000;
 const direct=raw[names.indexOf(winner.lang)]??0;
 // Don't let unrelated classes redistributed by restrict() manufacture
 // weak evidence. The pinned model explicitly groups close languages,
 // and a restricted Russian score may include related Slavic classes.
 const evidence=direct>=.15||(winner.lang==='ru'&&['uk','be'].includes(top)&&direct>=.045);
 const strong=!!winner.lang&&seconds>=.25&&confidence>=.55&&gap>=.20&&relative>=.72;
 // A short phrase can have low global probability but distinguish the
 // chosen speakers very clearly. Never normalize near-zero scores to 100%.
 // In particular the reproduced "ru 0.03" Spanish fragment stays unknown.
 // A fresh ~1.5 s window whose top raw class is one of the two
 // selected languages and dominates the other can switch the provisional
 // decoder promptly. This is not used as strong whole-phrase correction.
 const decisive=!!winner.lang&&seconds>=1.25&&confidence>=.35&&direct>=.30&&top===winner.lang&&gap>=.25&&relative>=.90;
 const usable=strong||decisive||(!!winner.lang&&seconds>=.50&&seconds<=1.60&&evidence&&confidence>=.18&&gap>=.15&&relative>=.88
  &&!(top==='other'&&topConfidence>=.35)
  &&!(!selected.includes(top)&&topConfidence>=.70));
 return {lang:usable?winner.lang:null,candidate:winner.lang,confidence,runner,relative,strong,decisive,usable,speech:speechSamples>0,speechSamples,top,topConfidence,scores:Object.fromEntries(scores.map(s=>[s.lang,s.prob]))};
}
