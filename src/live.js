// The Rust session returns committed words and a replaceable open/tail.
export function emptyTranscript(){return {committed:[],partial:[]};}
export function applyAsrEvents(state,events){
 for(const event of events||[]){
  if(event.type==='commit'){state.committed.push(...(event.words||[]));state.partial=[];}
  else if(event.type==='replace'){state.committed=[...(event.words||[])];state.partial=[];}
  else if(event.type==='partial')state.partial=[...(event.open||[]),...(event.tail||[])];
 }
 return state;
}
export function wordsText(words){return words.map((w,i)=>(i&&!w.join?' ':'')+w.text).join('').trim();}
export function transcriptText(state,final=false){return wordsText(final?state.committed:[...state.committed,...state.partial]);}
// Do not move a live draft to the other side on a weak contradictory
// language guess. A confident change restarts the Rust session with audio replay.
export function selectLiveLanguage(previous,detected,final=false){
 if(!detected.lang)return previous??null;
 if(!previous||detected.lang===previous)return detected.lang;
 return detected.confidence>=(final?.55:.65)?detected.lang:previous;
}
