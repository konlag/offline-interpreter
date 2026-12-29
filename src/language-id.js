// Use original language probabilities, not tinylid_restrict's remapped
// probabilities as proof of identity. An unrelated top "uk" must never
// become a confident Russian session merely because Russian is selected.
export function decideLanguage(names,raw,restricted,selected,speechSamples){
 const scores=selected.map(lang=>({lang,prob:raw[names.indexOf(lang)]??0})).sort((a,b)=>b.prob-a.prob);
 const winner=scores[0]??{lang:null,prob:0},runner=scores[1]?.prob??0;
 const confidence=Number.isFinite(winner.prob)?winner.prob:0;
 const gap=confidence-runner,relative=confidence+runner>0?confidence/(confidence+runner):0;
 let top=null,topConfidence=0;
 for(let i=0;i<names.length;i++)if(raw[i]>topConfidence){top=names[i];topConfidence=raw[i];}
 const seconds=speechSamples/16000;
 const strong=!!winner.lang&&top===winner.lang&&seconds>=.25&&confidence>=.55&&gap>=.20&&relative>=.72;
 const decisive=!!winner.lang&&top===winner.lang&&seconds>=1.25&&confidence>=.30&&gap>=.25&&relative>=.90;
 const weak=!!winner.lang&&seconds>=.50&&seconds<=1.60&&confidence>=.18&&gap>=.15&&relative>=.88
  &&!(top==='other'&&topConfidence>=.35)&&!(!selected.includes(top)&&topConfidence>=.70);
 const usable=strong||decisive||weak;
 const relatedScores=Object.fromEntries(selected.map(lang=>[lang,restricted[names.indexOf(lang)]??0]));
 return {lang:usable?winner.lang:null,candidate:winner.lang,confidence,runner,relative,strong,decisive,usable,speech:speechSamples>0,speechSamples,top,topConfidence,scores:Object.fromEntries(scores.map(s=>[s.lang,s.prob])),relatedScores};
}
// A secondary decode is appropriate for actual speech whose classifier
// is ambiguous. No automatic transcription of arbitrary near-zero noise.
export function shouldVerifyUnknown(d){
 if(!d?.speech||d.speechSamples<7200)return false;
 const direct=Object.values(d.scores||{}).reduce((a,b)=>a+b,0);
 const related=Math.max(0,...Object.values(d.relatedScores||{}));
 return direct>=.06||related>=.20;
}
