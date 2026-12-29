// A compact, offline membership filter for expanded Hunspell word forms.
// It is only a plausibility signal, never a spelling correction.
export function normalizeWord(word,lang){
 let normalized=word.normalize('NFC').toLocaleLowerCase(lang).replace(/’/gu,"'");
 if(lang==='ru')normalized=normalized.replace(/ё/gu,'е');
 return normalized;
}
function hashes(word){
 let a=2166136261,b=0x9e3779b1;
 for(let i=0;i<word.length;i++){
  const c=word.charCodeAt(i);
  a=Math.imul(a^c,16777619);
  b=Math.imul(b^c,0x85ebca6b);b=(b<<13)|(b>>>19);
 }
 a^=a>>>16;b^=b>>>16;
 return [a>>>0,(b|1)>>>0];
}
export function bloomAdd(bits,word){
 const [a,b]=hashes(word),n=bits.length*8;
 for(let i=0;i<8;i++){const j=((a+Math.imul(i,b))>>>0)%n;bits[j>>>3]|=1<<(j&7);}
}
export function bloomHas(bits,word){
 const [a,b]=hashes(word),n=bits.length*8;
 for(let i=0;i<8;i++){const j=((a+Math.imul(i,b))>>>0)%n;if(!(bits[j>>>3]&(1<<(j&7))))return false;}
 return true;
}
export function assessText(text,lang,contains){
 const words=(text??'').match(/[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu)||[];
 let known=0,knownLetters=0,totalLetters=0,wrongScript=0;
 for(const word of words){
  const normalized=normalizeWord(word,lang),letters=[...normalized].filter(c=>/\p{L}/u.test(c)).length;
  const scriptOk=lang==='ru'?/^[\p{Script=Cyrillic}\p{M}'-]+$/u.test(normalized):/^[\p{Script=Latin}\p{M}'-]+$/u.test(normalized);
  totalLetters+=letters;
  if(!scriptOk)wrongScript+=letters;
  else if(contains(normalized)){known++;knownLetters+=letters;}
 }
 return {words:words.length,known,knownLetters,totalLetters,wrongScript,coverage:totalLetters?knownLetters/totalLetters:0};
}

// The acoustic classifier is not infallible on very short phrases or accented
// speech, and neither is the text: on noise one decoder can stay silent while
// the other invents a natural sentence. Text that agrees with the sound needs
// little; text that contradicts it must be clearly the more natural one.
const natural=(r,coverage,known=2)=>!!r&&!r.evidence.wrongScript&&r.evidence.coverage>=coverage&&r.evidence.known>=known&&r.evidence.knownLetters>=4;
export function lexicalChoice(results,preferred,detected={}){
 const candidates=results.filter(r=>r.text?.trim()).sort((a,b)=>b.evidence.coverage-a.evidence.coverage||b.evidence.known-a.evidence.known);
 const best=candidates[0],old=candidates.find(r=>r.lang===preferred);
 if(!best)return null;
 const gap=best.evidence.coverage-(candidates[1]?.evidence.coverage??0);
 // A strong DIRECT acoustic classification is still useful for names,
 // numbers and unfamiliar vocabulary.
 if(detected.strong&&old&&detected.lang===old.lang)return best!==old&&natural(best,.88)&&gap>=.35?best:old;
 // Otherwise expect the language the sound favors, or that of the open phrase.
 const expected=detected.leaning??preferred??null;
 if(!expected)return natural(best,.65)&&gap>=.30?best:null;
 if(best.lang===expected&&natural(best,.50))return best;
 // Heavily accented Spanish scored at most about 0.2 for Russian, while real
 // Russian scores well above that: only unsure sound can be overruled by text.
 const unsure=(detected.scores?.[expected]??0)<.25;
 if(best.lang!==expected&&unsure&&natural(best,.75)&&gap>=.40)return best;
 const own=candidates.find(r=>r.lang===expected);
 if(natural(own,.60,1))return own;
 // A phrase opened on strong evidence may continue with names or foreign
 // words. Keep it unless the sound now favors the other language.
 return detected.supported&&own&&own===old&&natural(own,.30)?own:null;
}
