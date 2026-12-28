export const languages={ru:'Русский',es:'Español',en:'English'};
export const ASR_REV='8bdecc4d2bdd3eb53f3c7961372f8b102ea86dd0';
export const asrBase='https://raw.githubusercontent.com/dkaraush/tinyasr/'+ASR_REV+'/models/';
export const asrModel={ru:'en-ru-uk.tzf.gz',en:'en-ru-uk.tzf.gz',es:'en-es-it-pt.tzf.gz'};
export const asrFiles=(a,b)=>[...new Set(['silero_vad.onnx.gz','tinylid.bin.gz',asrModel[a],asrModel[b]])];
export const pairKey=(a,b)=>[a,b].sort().join('-');
export function routeLanguage(scores, selected, minimum=.40, margin=.10){
 const ranked=Object.entries(scores).sort((a,b)=>b[1]-a[1]);
 const [best,next]=ranked;
 return best&&selected.includes(best[0])&&best[1]>=minimum&&best[1]-(next?.[1]??0)>=margin?best[0]:null;
}
export function appendTurn(turns,source,text,translation){return [...turns,{source,text,translation}];}
export function paneText(turns,language){return turns.map(t=>t.source===language?t.text:t.translation??'…').join('\n');}
