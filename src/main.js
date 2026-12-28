import './style.css';
import {languages,pairKey,paneText} from './catalog.js';
import {Microphone} from './audio.js';
import {EngineRPC,TranslationRouter} from './rpc.js';
const i18n={
ru:{settings:'Настройки',interface:'Язык интерфейса',models:'Языковые пары',install:'Загрузить',ready:'Загружено',close:'Закрыть',start:'Микрофон',stop:'Стоп',placeholder:'Напишите или произнесите фразу…',send:'Перевести',need:'Сначала загрузите языковую пару',unknown:'Язык не определён. Повторите фразу.',loading:'Загрузка моделей…',listening:'Слушаю',clear:'Очистить',offline:'Офлайн',error:'Ошибка',info:'Интернет нужен только для установки моделей. Разговор не сохраняется после закрытия приложения.'},
es:{settings:'Ajustes',interface:'Idioma de la interfaz',models:'Pares de idiomas',install:'Descargar',ready:'Instalado',close:'Cerrar',start:'Micrófono',stop:'Parar',placeholder:'Escribí o decí una frase…',send:'Traducir',need:'Descargá primero el par de idiomas',unknown:'Idioma no reconocido. Repetí la frase.',loading:'Descargando modelos…',listening:'Escuchando',clear:'Borrar',offline:'Sin conexión',error:'Error',info:'Solo se necesita internet para instalar modelos. La conversación no se guarda al cerrar la app.'},
en:{settings:'Settings',interface:'Interface language',models:'Language pairs',install:'Download',ready:'Installed',close:'Close',start:'Microphone',stop:'Stop',placeholder:'Type or speak a phrase…',send:'Translate',need:'Download this language pair first',unknown:'Language uncertain. Please repeat.',loading:'Downloading models…',listening:'Listening',clear:'Clear',offline:'Offline',error:'Error',info:'Internet is needed only to install models. Conversations are not saved after closing the app.'}};
function read(key,def){try{return JSON.parse(localStorage.getItem(key))??def;}catch{return def;}}
let ui=read('ui','ru'),selected=read('languages',['es','ru']),installed=read('installed',[]),turns=[],drafts=['',''],listening=false,busy=false;
if(!i18n[ui])ui='ru';if(selected.length!==2||!selected.every(v=>v in languages)||selected[0]===selected[1])selected=['es','ru'];
const save=(k,v)=>localStorage.setItem(k,JSON.stringify(v)),t=k=>i18n[ui][k];
function onProgress(message){setStatus(message);document.querySelector('#download-status')?.replaceChildren(message);}
const speechEngine=new EngineRPC(()=>new Worker(new URL('./engine.worker.js',import.meta.url),{type:'module'}),onProgress);
const mt=new TranslationRouter(()=>new EngineRPC(()=>new Worker(new URL('./translator.worker.js',import.meta.url),{type:'module'}),onProgress));
function call(type,args={},transfer=[]){return speechEngine.call(type,args,transfer,type==='install'?600000:90000);}
const mic=new Microphone(),app=document.querySelector('#app'),settings=document.querySelector('#settings');
const loaded=()=>installed.includes(pairKey(...selected));
const options=(value,exclude)=>Object.entries(languages).filter(([k])=>k!==exclude).map(([k,v])=>'<option value="'+k+'"'+(k===value?' selected':'')+'>'+v+'</option>').join('');
function pane(i){return '<section class="pane '+(i===0?'up':'')+'" aria-label="'+languages[selected[i]]+'"><div class="history" id="history'+i+'" aria-live="polite"></div><form data-side="'+i+'"><textarea rows="2" id="input'+i+'" placeholder="'+i18n[selected[i]].placeholder+'"></textarea><button class="send" type="submit" aria-label="'+t('send')+'">↑</button></form></section>';}
function selector(i){return '<section class="selector '+(i===0?'up':'')+'"><select aria-label="'+t('interface')+' '+(i+1)+'" data-lang="'+i+'">'+options(selected[i],selected[1-i])+'</select><button type="button" class="mic" aria-label="'+t('start')+'">🎙</button><button type="button" class="gear" aria-label="'+t('settings')+'">⚙</button></section>';}
function render(){app.innerHTML=pane(0)+selector(0)+selector(1)+pane(1);for(let i=0;i<2;i++){const input=document.querySelector('#input'+i);input.value=drafts[i];input.addEventListener('input',()=>drafts[i]=input.value);document.querySelector('[data-lang="'+i+'"]').addEventListener('change',async e=>{if(listening)await toggleMic();uncertain=null;selected[i]=e.target.value;save('languages',selected);turns=[];drafts=['',''];render();});}
 app.querySelectorAll('form').forEach(f=>f.addEventListener('submit',e=>{e.preventDefault();const i=+f.dataset.side,text=drafts[i].trim();if(!text)return;drafts[i]='';document.querySelector('#input'+i).value='';const source=selected[i],langs=[...selected];speechQueue=speechQueue.then(()=>langs.every((l,j)=>selected[j]===l)?translateTurn(source,text):undefined).catch(e=>setStatus(e.message));}));
 app.querySelectorAll('.gear').forEach(b=>b.onclick=openSettings);app.querySelectorAll('.mic').forEach((b,i)=>b.onclick=()=>toggleMic(i));updateHistory();setStatus(loaded()?t('offline'):t('need'));updateButtons();}
function updateHistory(){for(let i=0;i<2;i++){const history=document.querySelector('#history'+i);history.replaceChildren();for(const turn of turns){const p=document.createElement('p');p.className=turn.source===selected[i]?'source':'translated';p.textContent=turn.source===selected[i]?turn.text:turn.translation??'…';history.append(p);}history.scrollTop=history.scrollHeight;}}
function setStatus(message){for(const el of app.querySelectorAll('.selector')){let span=el.querySelector('.status');if(!span){span=document.createElement('small');span.className='status';el.append(span);}span.textContent=message;}}
function updateButtons(){app.querySelectorAll('.mic').forEach(b=>{b.textContent=uncertain?'?':listening?'■':'🎙';b.classList.toggle('live',listening);b.setAttribute('aria-label',listening?t('stop'):t('start'));});app.querySelectorAll('select').forEach(e=>e.disabled=listening||busy);}
async function translateTurn(source,text){if(!loaded()){setStatus(t('need'));openSettings();return;}busy=true;updateButtons();const other=selected.find(v=>v!==source);const turn={source,text,translation:null};turns.push(turn);updateHistory();try{setStatus(source+' → '+other+' · '+(ui==='ru'?'Перевожу':ui==='es'?'Traduciendo':'Translating'));turn.translation=await mt.translate(source,other,text);setStatus(listening?t('listening'):t('offline'));}catch(e){turn.translation=t('error')+': '+e.message;setStatus(e.message);}finally{busy=false;updateButtons();updateHistory();}}
let speechQueue=Promise.resolve(), uncertain=null;
function uncertainHint(){return ui==='ru'?'Не уверен в языке. Нажмите микрофон нужного языка.':ui==='es'?'Idioma incierto. Tocá el micrófono del idioma correcto.':'Language uncertain. Tap the microphone for the correct language.';}
async function processSpeech(pcm,langs,forced){
 if(!langs.every((l,i)=>selected[i]===l))return;
 setStatus(ui==='ru'?'Распознаю речь…':ui==='es'?'Reconociendo voz…':'Recognizing speech…');
 // Keep one uncertain phrase in RAM only so either person can select its
 // language without repeating. Transfer a copy; the original stays local.
 const copy=pcm.slice();
 const result=await call('recognize',{pcm:copy,languages:langs,forced},[copy.buffer]);
 if(result.lang&&result.text){
  uncertain=null;await translateTurn(result.lang,result.text);
 }else if(!result.lang&&!forced){
  uncertain={pcm,langs};updateButtons();setStatus(uncertainHint());
 }else{
  uncertain=null;setStatus(ui==='ru'?'Речь не распознана. Повторите фразу.':ui==='es'?'No se reconoció la frase. Repetila.':'No speech recognized. Please repeat.');
 }
}
async function toggleMic(side){
 if(uncertain&&Number.isInteger(side)){
  const {pcm,langs}=uncertain;uncertain=null;updateButtons();const forced=selected[side];
  speechQueue=speechQueue.then(()=>processSpeech(pcm,langs,forced)).catch(e=>setStatus(e.message));return;
 }
 if(listening){listening=false;await mic.stop();updateButtons();setStatus(t('offline'));return;}
 if(!loaded()){openSettings();return;}
 try{await mic.start(pcm=>{const langs=[...selected];
  speechQueue=speechQueue.then(()=>processSpeech(pcm,langs)).catch(e=>setStatus(e.message));
 },e=>setStatus(e.message));listening=true;setStatus(t('listening'));updateButtons();}
 catch(e){setStatus(e.name==='NotAllowedError'?(ui==='ru'?'Нет доступа к микрофону. Проверьте разрешения Android.':ui==='es'?'Sin permiso de micrófono. Revisá los permisos.':'Microphone permission denied. Check app permissions.'):e.message);}
}
function openSettings(){if(busy)return;if(listening)void toggleMic();settings.innerHTML='<h2>'+t('settings')+'</h2><label>'+t('interface')+'<select id="ui">'+options(ui)+'</select></label><h3>'+t('models')+'</h3><p class="note">'+t('info')+'</p><div id="pairs"></div><p id="download-status" role="status"></p><button id="clear">'+t('clear')+'</button><button id="close">'+t('close')+'</button>';
 document.querySelector('#ui').onchange=e=>{ui=e.target.value;save('ui',ui);render();openSettings();};
 const pairs=document.querySelector('#pairs');for(const p of [['ru','es'],['ru','en'],['es','en']]){const row=document.createElement('div');row.className='pack';const label=document.createElement('span');label.textContent=languages[p[0]]+' ↔ '+languages[p[1]];const b=document.createElement('button');b.textContent=installed.includes(pairKey(...p))?t('ready'):t('install');b.onclick=async()=>{for(const btn of settings.querySelectorAll('button,select'))btn.disabled=true;setStatus(t('loading'));document.querySelector('#download-status').textContent=t('loading');try{await call('install',{languages:p});installed=[...new Set([...installed,pairKey(...p)])];save('installed',installed);render();openSettings();}catch(e){document.querySelector('#download-status').textContent=e.message;for(const btn of settings.querySelectorAll('button,select'))btn.disabled=false;}};row.append(label,b);pairs.append(row);}
 document.querySelector('#clear').onclick=()=>{uncertain=null;turns=[];drafts=['',''];render();settings.close();};document.querySelector('#close').onclick=()=>settings.close();if(!settings.open)settings.showModal();}
render();
document.addEventListener("visibilitychange",()=>{if(document.hidden&&listening)void toggleMic();});
