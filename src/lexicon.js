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

// The acoustic classifier is not infallible on very short phrases or
// accented speech. Require a clearly more natural alternate transcript;
// do not choose one dictionary word over an equally plausible answer.
export function lexicalChoice(results,preferred,detected={}){
 const byLanguage=detected.scores||{};
 const candidates=results.filter(r=>r.text?.trim()).sort((a,b)=>b.evidence.coverage-a.evidence.coverage||b.evidence.known-a.evidence.known);
 const best=candidates[0],next=candidates[1],old=candidates.find(r=>r.lang===preferred);
 if(!best)return null;
 const quality=best.evidence;
 const gap=quality.coverage-(next?.evidence.coverage??0);
 const twoWords=quality.known>=2&&quality.knownLetters>=4;
 const singleSupported=quality.known===1&&quality.knownLetters>=4&&(byLanguage[best.lang]??0)>=.15;
 const compelling=quality.coverage>=.88&&!quality.wrongScript&&gap>=.35&&(twoWords||singleSupported);
 if(compelling)return best;
 // A strong DIRECT acoustic classification is still useful for names,
 // numbers and unfamiliar vocabulary. A weak decision requires natural
 // text and must not compete with an equally plausible other transcript.
 if(old&&detected.strong&&detected.lang===old.lang)return old;
 if(old&&detected.lang===old.lang&&detected.usable&&old.evidence.coverage>=.75&&
    (byLanguage[old.lang]??0)>=.18&&(next?.lang===old.lang||!next||gap>=.20))return old;
 return null;
}
