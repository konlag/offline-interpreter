import './style.css';
import {languages,pairKey} from './catalog.js';
import {Microphone} from './audio.js';
import {EngineRPC,TranslationRouter} from './rpc.js';
const i18n={
ru:{settings:'Настройки',interface:'Язык интерфейса',models:'Языковые пары',install:'Загрузить',ready:'Загружено',close:'Закрыть',start:'Микрофон',stop:'Стоп',placeholder:'Напишите или произнесите фразу…',send:'Перевести',need:'Сначала загрузите языковую пару',unknown:'Язык не определён. Повторите фразу.',loading:'Загрузка моделей…',listening:'Слушаю',clear:'Очистить',offline:'Офлайн',error:'Ошибка',info:'Интернет нужен только для установки моделей. Разговор не сохраняется после закрытия приложения.'},
es:{settings:'Ajustes',interface:'Idioma de la interfaz',models:'Pares de idiomas',install:'Descargar',ready:'Instalado',close:'Cerrar',start:'Micrófono',stop:'Parar',placeholder:'Escribí o decí una frase…',send:'Traducir',need:'Descargá primero el par de idiomas',unknown:'Idioma no reconocido. Repetí la frase.',loading:'Descargando modelos…',listening:'Escuchando',clear:'Borrar',offline:'Sin conexión',error:'Error',info:'Solo se necesita internet para instalar modelos. La conversación no se guarda al cerrar la app.'},
en:{settings:'Settings',interface:'Interface language',models:'Language pairs',install:'Download',ready:'Installed',close:'Close',start:'Microphone',stop:'Stop',placeholder:'Type or speak a phrase…',send:'Translate',need:'Download this language pair first',unknown:'Language uncertain. Please repeat.',loading:'Downloading models…',listening:'Listening',clear:'Clear',offline:'Offline',error:'Error',info:'Internet is needed only to install models. Conversations are not saved after closing the app.'}};

function read(key,def){try{return JSON.parse(localStorage.getItem(key))??def;}catch{return def;}}
let ui=read('ui','ru'),selected=read('languages',['es','ru']),installed=read('installed',[]);
let turns=[],drafts=['',''],liveDraft=null,uncertain=null,listening=false,starting=false,busy=0,epoch=0,micSerial=0;
let asrQueue=Promise.resolve();
if(!i18n[ui])ui='ru';if(selected.length!==2||!selected.every(v=>v in languages)||selected[0]===selected[1])selected=['es','ru'];
const save=(k,v)=>localStorage.setItem(k,JSON.stringify(v)),t=k=>i18n[ui][k];
const mic=new Microphone(),app=document.querySelector('#app'),settings=document.querySelector('#settings');
function onProgress(message){setStatus(message);document.querySelector('#download-status')?.replaceChildren(message);}
const speechEngine=new EngineRPC(()=>new Worker(new URL('./engine.worker.js',import.meta.url),{type:'module'}),onProgress);
const mt=new TranslationRouter(()=>new EngineRPC(()=>new Worker(new URL('./translator.worker.js',import.meta.url),{type:'module'}),onProgress));
function call(type,args={},transfer=[]){return speechEngine.call(type,args,transfer,type==='install'?600000:90000);}
const loaded=()=>installed.includes(pairKey(...selected));
const options=(value,exclude)=>Object.entries(languages).filter(([k])=>k!==exclude).map(([k,v])=>'<option value="'+k+'"'+(k===value?' selected':'')+'>'+v+'</option>').join('');
const eraser='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 14 9-9a2 2 0 0 1 2.8 0l4.2 4.2a2 2 0 0 1 0 2.8L13 19H9L4 14Z"/><path d="m9 9 8 8M12 19h9"/></svg>';
function pane(i){return '<section class="pane '+(i===0?'up':'')+'" aria-label="'+languages[selected[i]]+'"><div class="history" id="history'+i+'" aria-live="polite"></div><form data-side="'+i+'"><textarea rows="2" id="input'+i+'" placeholder="'+i18n[selected[i]].placeholder+'"></textarea><button class="send" type="submit" aria-label="'+t('send')+'">↑</button></form></section>';}
function selector(i){return '<section class="selector '+(i===0?'up':'')+'"><select aria-label="'+t('interface')+' '+(i+1)+'" data-lang="'+i+'">'+options(selected[i],selected[1-i])+'</select><button type="button" class="mic" aria-label="'+t('start')+'">🎙</button><button type="button" class="erase" aria-label="'+t('clear')+'" title="'+t('clear')+'">'+eraser+'</button><button type="button" class="gear" aria-label="'+t('settings')+'">⚙</button></section>';}
function render(){
 app.innerHTML=pane(0)+selector(0)+selector(1)+pane(1);
 for(let i=0;i<2;i++){
  const input=document.querySelector('#input'+i);input.value=drafts[i];input.addEventListener('input',()=>drafts[i]=input.value);
  document.querySelector('[data-lang="'+i+'"]').addEventListener('change',async e=>{const lang=e.target.value;if(listening)await stopMic(false);clearConversation();selected[i]=lang;save('languages',selected);render();});
 }
 app.querySelectorAll('form').forEach(f=>f.addEventListener('submit',e=>{e.preventDefault();const i=+f.dataset.side,text=drafts[i].trim();if(!text)return;if(!loaded()){openSettings();return;}drafts[i]='';document.querySelector('#input'+i).value='';void translateTurn(selected[i],text,epoch);}));
 app.querySelectorAll('.gear').forEach(b=>b.onclick=openSettings);app.querySelectorAll('.mic').forEach((b,i)=>b.onclick=()=>toggleMic(i));app.querySelectorAll('.erase').forEach(b=>b.onclick=clearConversation);
 updateHistory();setStatus(loaded()?t('offline'):t('need'));updateButtons();
}
function updateHistory(){
 for(let i=0;i<2;i++){
  const history=document.querySelector('#history'+i);history.replaceChildren();
  for(const turn of turns){const p=document.createElement('p');p.className=turn.source===selected[i]?'source':'translated';p.textContent=turn.source===selected[i]?turn.text:turn.translation??'…';history.append(p);}
  if(liveDraft?.lang===selected[i]&&liveDraft.text){const p=document.createElement('p');p.className='source live-draft';p.textContent=liveDraft.text+' …';history.append(p);}
  history.scrollTop=history.scrollHeight;
 }
}
function setStatus(message){for(const el of app.querySelectorAll('.selector')){let span=el.querySelector('.status');if(!span){span=document.createElement('small');span.className='status';el.append(span);}span.textContent=message;}}
function updateButtons(){app.querySelectorAll('.mic').forEach(b=>{b.textContent=uncertain?'?':listening?'■':'🎙';b.classList.toggle('live',listening);b.disabled=starting;b.setAttribute('aria-label',listening?t('stop'):t('start'));});app.querySelectorAll('select').forEach(e=>e.disabled=listening||starting||busy>0);}
function clearConversation(){
 // A clear must invalidate asynchronous results; model caches and settings
 // are deliberately untouched, and a listening microphone can stay running.
 epoch++;turns=[];drafts=['',''];liveDraft=null;uncertain=null;busy=0;mic.discard();speechEngine.reset(Error('Conversation cleared'));mt.reset();asrQueue=Promise.resolve();
 for(let i=0;i<2;i++){const field=document.querySelector('#input'+i);if(field)field.value='';}
 updateHistory();updateButtons();setStatus(listening?t('listening'):loaded()?t('offline'):t('need'));
}
async function translateTurn(source,text,g){
 if(g!==epoch||!loaded())return;const other=selected.find(v=>v!==source);if(!other)return;
 busy++;updateButtons();const turn={source,text,translation:null};turns.push(turn);updateHistory();
 try{
  setStatus(source+' → '+other+' · '+(ui==='ru'?'Перевожу':ui==='es'?'Traduciendo':'Translating'));
  const result=await mt.translate(source,other,text);if(g!==epoch)return;turn.translation=result;
  setStatus(listening?t('listening'):t('offline'));
 }catch(e){if(g===epoch){turn.translation=t('error')+': '+e.message;setStatus(e.message);}}
 finally{if(g===epoch){busy--;updateButtons();updateHistory();}}
}
function uncertainHint(){return ui==='ru'?'Не уверен в языке. Нажмите микрофон нужного языка.':ui==='es'?'Idioma incierto. Tocá el micrófono del idioma correcto.':'Language uncertain. Tap the microphone for the correct language.';}
function enqueueSpeech(g,work){
 asrQueue=asrQueue.then(async()=>{if(g===epoch)await work();}).catch(e=>{if(g===epoch)setStatus(e.message);});
}
function captureChunk(pcm,id){
 const g=epoch,turn=micSerial+':'+id+':'+g,languages=[...selected];
 enqueueSpeech(g,async()=>{
  const result=await call('streamPush',{turn,pcm,languages},[pcm.buffer]);if(g!==epoch)return;
  liveDraft=result.lang&&result.text?result:null;updateHistory();
 });
}
function captureEnd(pcm,id){
 const g=epoch,turn=micSerial+':'+id+':'+g,languages=[...selected];
 enqueueSpeech(g,async()=>{
  let result=await call('streamFinish',{turn,languages});if(g!==epoch)return;
  // Full-context fallback if the live decoder had no committed words.
  if(result.lang&&!result.text){const copy=pcm.slice();result=await call('recognize',{pcm:copy,languages,forced:result.lang},[copy.buffer]);if(g!==epoch)return;}
  liveDraft=null;updateHistory();
  if(result.lang&&result.text){uncertain=null;updateButtons();void translateTurn(result.lang,result.text,g);}
  else if(!result.lang){uncertain={pcm,langs:languages};updateButtons();setStatus(uncertainHint());}
  else{uncertain=null;updateButtons();setStatus(ui==='ru'?'Речь не распознана. Повторите фразу.':ui==='es'?'No se reconoció la frase. Repetila.':'No speech recognized. Please repeat.');}
 });
}
async function stopMic(finalize=true){listening=false;await mic.stop(finalize);updateButtons();setStatus(t('offline'));}
async function toggleMic(side){
 if(starting)return;
 if(uncertain&&Number.isInteger(side)){
  const {pcm,langs}=uncertain;uncertain=null;updateButtons();const forced=selected[side],g=epoch;
  enqueueSpeech(g,async()=>{const copy=pcm.slice();const result=await call('recognize',{pcm:copy,languages:langs,forced},[copy.buffer]);if(g!==epoch)return;if(result.text)void translateTurn(result.lang,result.text,g);else setStatus(t('unknown'));});return;
 }
 if(listening){await stopMic();return;}
 if(!loaded()){openSettings();return;}
 starting=true;updateButtons();const g=epoch;micSerial++;
 try{
  await mic.start(captureEnd,e=>setStatus(e.message),captureChunk);
  listening=true;setStatus(t('listening'));
  enqueueSpeech(g,()=>call('prepare',{languages:[...selected]}));
 }catch(e){setStatus(e.name==='NotAllowedError'?(ui==='ru'?'Нет доступа к микрофону. Проверьте разрешения Android.':ui==='es'?'Sin permiso de micrófono. Revisá los permisos.':'Microphone permission denied. Check app permissions.'):e.message);}
 finally{starting=false;updateButtons();}
}
function openSettings(){
 if(busy>0||starting)return;if(listening)void stopMic();
 settings.innerHTML='<h2>'+t('settings')+'</h2><label>'+t('interface')+'<select id="ui">'+options(ui)+'</select></label><h3>'+t('models')+'</h3><p class="note">'+t('info')+'</p><div id="pairs"></div><p id="download-status" role="status"></p><button id="clear">'+t('clear')+'</button><button id="close">'+t('close')+'</button>';
 document.querySelector('#ui').onchange=e=>{ui=e.target.value;save('ui',ui);render();openSettings();};
 const pairs=document.querySelector('#pairs');for(const p of [['ru','es'],['ru','en'],['es','en']]){
  const row=document.createElement('div');row.className='pack';const label=document.createElement('span');label.textContent=languages[p[0]]+' ↔ '+languages[p[1]];
  const b=document.createElement('button');b.textContent=installed.includes(pairKey(...p))?t('ready'):t('install');
  b.onclick=async()=>{for(const btn of settings.querySelectorAll('button,select'))btn.disabled=true;setStatus(t('loading'));document.querySelector('#download-status').textContent=t('loading');try{await call('install',{languages:p});installed=[...new Set([...installed,pairKey(...p)])];save('installed',installed);render();openSettings();}catch(e){document.querySelector('#download-status').textContent=e.message;for(const btn of settings.querySelectorAll('button,select'))btn.disabled=false;}};
  row.append(label,b);pairs.append(row);
 }
 document.querySelector('#clear').onclick=()=>{clearConversation();settings.close();};document.querySelector('#close').onclick=()=>settings.close();if(!settings.open)settings.showModal();
}
render();
document.addEventListener("visibilitychange",()=>{if(document.hidden&&listening)void stopMic();});
