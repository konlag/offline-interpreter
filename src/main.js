import './style.css';
import {languages,pairKey} from './catalog.js';
import {Microphone} from './audio.js';
import {bindForeground} from './lifecycle.js';
import {EngineRPC,TranslationRouter} from './rpc.js';
import {createSpeechPlayer,installVoice,voiceInstalled} from './tts.js';
import {voices} from './voice-catalog.js';
import {FarSideKeyboard} from './keyboard.js';
import {exportBeforeClear} from './transcript.js';
import {saveTranscript} from './save-transcript.js';
const i18n={
ru:{saveConversation:'Сохранять беседу перед очисткой',saveNote:'TXT с оригиналами и переводами в папке «Загрузки». Файл остаётся на устройстве после очистки.',saveWorking:'Сохраняю беседу…',saveDone:'Сохранено',saveError:'Не удалось сохранить беседу. История не очищена.',noTranslation:'[Перевод недоступен]',diagnostic:'Диагностика распознавания',diagNote:'Локальный журнал языков и сессий, без аудио или текста. Open — открытие, close — освобождение сессии.',repair:'Проверить / восстановить',voiceModels:'Голосовые модели', autoOn:'Автоозвучивание включено',autoOff:'Автоозвучивание выключено',play:'Озвучить сообщение',voiceNeed:'Загрузите голосовую модель в настройках',speaking:'Озвучиваю',ttsError:'Ошибка озвучивания',voiceNote:'Голосовые модели скачиваются отдельно. Нажмите «Загрузить» для нужных языков.',settings:'Настройки',interface:'Язык интерфейса',models:'Языковые пары',install:'Загрузить',ready:'Загружено',close:'Закрыть',start:'Микрофон',stop:'Стоп',placeholder:'Напишите или произнесите фразу…',send:'Перевести',need:'Сначала загрузите языковую пару',paused:'Микрофон приостановлен',loading:'Загрузка моделей…',listening:'Слушаю',clear:'Очистить',offline:'Офлайн',error:'Ошибка',info:'Интернет нужен только для установки моделей. Без экспорта история исчезает после закрытия приложения.'},
es:{saveConversation:'Guardar la conversación antes de borrar',saveNote:'TXT con originales y traducciones en Descargas. El archivo permanece en el dispositivo.',saveWorking:'Guardando conversación…',saveDone:'Guardado',saveError:'No se pudo guardar. La conversación no se borró.',noTranslation:'[Traducción no disponible]',diagnostic:'Diagnóstico de reconocimiento',diagNote:'Registro local de idiomas y sesiones, sin audio ni texto. Open — apertura, close — liberación.',repair:'Verificar / reparar',voiceModels:'Modelos de voz',autoOn:'Lectura automática activada',autoOff:'Lectura automática desactivada',play:'Reproducir mensaje',voiceNeed:'Descargá el modelo de voz en Ajustes',speaking:'Reproduciendo',ttsError:'Error de voz',voiceNote:'Descargá los modelos de voz por separado para cada idioma.',settings:'Ajustes',interface:'Idioma de la interfaz',models:'Pares de idiomas',install:'Descargar',ready:'Instalado',close:'Cerrar',start:'Micrófono',stop:'Parar',placeholder:'Escribí o decí una frase…',send:'Traducir',need:'Descargá primero el par de idiomas',paused:'Micrófono en pausa',loading:'Descargando modelos…',listening:'Escuchando',clear:'Borrar',offline:'Sin conexión',error:'Error',info:'Solo se necesita internet para instalar modelos. Sin exportar, la conversación desaparece al cerrar la app.'},
en:{saveConversation:'Save conversation before clearing',saveNote:'TXT with the original messages and translations in Downloads. The file stays on the device.',saveWorking:'Saving conversation…',saveDone:'Saved',saveError:'Could not save. Conversation was not cleared.',noTranslation:'[Translation unavailable]',diagnostic:'Recognition diagnostics',diagNote:'Local language and session log, no audio or text. Open starts a session; close releases it.',repair:'Verify / repair',voiceModels:'Voice models',autoOn:'Automatic speech on',autoOff:'Automatic speech off',play:'Speak message',voiceNeed:'Download the voice model in Settings',speaking:'Speaking',ttsError:'Speech error',voiceNote:'Download voice models separately for each language.',settings:'Settings',interface:'Interface language',models:'Language pairs',install:'Download',ready:'Installed',close:'Close',start:'Microphone',stop:'Stop',placeholder:'Type or speak a phrase…',send:'Translate',need:'Download this language pair first',paused:'Microphone paused',loading:'Downloading models…',listening:'Listening',clear:'Clear',offline:'Offline',error:'Error',info:'Internet is needed only to install models. Without export, conversations are lost when the app closes.'}};

function read(key,def){try{return JSON.parse(localStorage.getItem(key))??def;}catch{return def;}}
let ui=read('ui','ru'),selected=read('languages',['es','ru']),installed=read('installed',[]);
let turns=[],drafts=['',''],liveDraft=null,listening=false,starting=false,stopping=false,busy=0,epoch=0,micSerial=0;
let asrQueue=Promise.resolve(),asrGeneration=0,startGeneration=0;
let foreground=!document.hidden,micWanted=false,installing=false,captureRecovery=1;
let speechTrace=[];
let farKeyboard=null;
let speechAuto=read('speechAuto',false)===true,installedVoices=[];
let saveConversation=read('saveConversation',false)===true,savingConversation=false;
if(!i18n[ui])ui='ru';if(selected.length!==2||!selected.every(v=>v in languages)||selected[0]===selected[1])selected=['es','ru'];
const save=(k,v)=>localStorage.setItem(k,JSON.stringify(v)),t=k=>i18n[ui][k];
const mic=new Microphone(),app=document.querySelector('#app'),settings=document.querySelector('#settings');
const player=createSpeechPlayer({
 onPlaying:active=>{mic.setPlayback(active);if(!foreground)return;setStatus(active?t('speaking'):listening?t('listening'):t('offline'));},
 onError:e=>{if(foreground)setStatus(t('ttsError')+': '+e.message);}
});
player.setAuto(speechAuto);
function unlockSpeech(){if(foreground)void player.unlock().catch(()=>{});}
function autoReady(){return selected.every(lang=>installedVoices.includes(lang));}
function setSpeechAuto(enabled){speechAuto=!!enabled;save('speechAuto',speechAuto);player.setAuto(speechAuto);updateButtons();}
async function toggleSpeechAuto(){
 unlockSpeech();
 if(speechAuto){setSpeechAuto(false);return;}
 if(!autoReady()){setStatus(t('voiceNeed'));openSettings();return;}
 setSpeechAuto(true);setStatus(t('autoOn'));
}
function speakMessage(lang,text){
 if(savingConversation||!foreground)return;unlockSpeech();
 if(!installedVoices.includes(lang)){setStatus(t('voiceNeed'));openSettings();return;}
 void player.speak(lang,text);
}
async function refreshVoices(){
 installedVoices=(await Promise.all(Object.keys(voices).map(async lang=>await voiceInstalled(lang)?lang:null))).filter(Boolean);
 if(speechAuto&&!autoReady())setSpeechAuto(false);
 updateButtons();
}

function onProgress(message){setStatus(message);document.querySelector('#download-status')?.replaceChildren(message);}
function renderSpeechTrace(){
 const field=document.querySelector('#speech-trace');
 if(!field)return;
 field.textContent=speechTrace.map(e=>{
  const time=e.time;
  if(e.event==='detect'){
   const scores=Object.entries(e.scores||{}).map(([l,p])=>l+'='+p.toFixed(2)).join(' ');
   const related=Object.entries(e.relatedScores||{}).map(([l,p])=>l+'='+p.toFixed(2)).join(' ');
   const speech=Number.isFinite(e.speechSamples)?' voice='+(e.speechSamples/16000).toFixed(2)+'s':'';
   const top=e.top?' top='+e.top+':'+e.topConfidence.toFixed(2):'';
   return time+' detect '+(e.candidate||'—')+' '+(Number.isFinite(e.confidence)?e.confidence.toFixed(2):'—')+' → '+(e.lang||'?')+(!e.lang&&e.leaning?' ('+e.leaning+'?)':'')+' active #'+(e.activeSession??'—')+(scores?' raw '+scores:'')+speech+top+(related?' related '+related:'');
  }
  if(e.event==='capture')return time+' capture '+e.sampleRate+' Hz → 16000 Hz mono';
  if(e.event==='reassign')return time+' reassign '+e.from+' → '+e.lang+' '+e.reason;
  if(e.event==='phrase-reset')return time+' phrase-reset '+e.lang;
  if(e.event==='verify')return time+' verify '+(e.lang||'?')+' '+e.alternatives.map(a=>a.lang+':'+a.known+'/'+a.words+' ('+a.coverage.toFixed(2)+')').join(' ');
  if(e.event==='phrase-language')return time+' phrase-language '+e.lang+' → '+(e.candidate||'?')+' '+(Number.isFinite(e.confidence)?e.confidence.toFixed(2):'—');
  if(e.event==='unknown')return time+' unknown '+(Number.isFinite(e.confidence)?e.confidence.toFixed(2):'—');
  if(e.event==='open'||e.event==='close')return time+' '+e.event+' #'+e.session+' '+e.lang+(e.actual?' actual='+e.actual:'')+(e.reason?' '+e.reason:'');
  return time+' '+e.event;
 }).join('\n');
 field.scrollTop=field.scrollHeight;
}
function addSpeechTrace(event){
 speechTrace.push({...event,time:new Date().toLocaleTimeString('en-GB',{hour12:false})});
 if(speechTrace.length>80)speechTrace.splice(0,speechTrace.length-80);
 renderSpeechTrace();
}
const speechEngine=new EngineRPC(()=>new Worker(new URL('./engine.worker.js',import.meta.url),{type:'module'}),onProgress,addSpeechTrace);
const mt=new TranslationRouter(()=>new EngineRPC(()=>new Worker(new URL('./translator.worker.js',import.meta.url),{type:'module'}),onProgress));
function call(type,args={},transfer=[]){return speechEngine.call(type,args,transfer,type==='install'?600000:type==='prepare'?90000:45000);}
const loaded=()=>installed.includes(pairKey(...selected));
const options=(value,exclude)=>Object.entries(languages).filter(([k])=>k!==exclude).map(([k,v])=>'<option value="'+k+'"'+(k===value?' selected':'')+'>'+v+'</option>').join('');
const eraser='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 14 9-9a2 2 0 0 1 2.8 0l4.2 4.2a2 2 0 0 1 0 2.8L13 19H9L4 14Z"/><path d="m9 9 8 8M12 19h9"/></svg>';
const speakerIcon=(muted=false)=>'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9v6h4l5 4V5L7 9H3Z"/>'+(muted?'<path d="m16 9 5 6m0-6-5 6"/>':'<path d="M16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>')+'</svg>';
function pane(i){return '<section class="pane '+(i===0?'up':'')+'" aria-label="'+languages[selected[i]]+'"><div class="history" id="history'+i+'" aria-live="polite"></div><form data-side="'+i+'"><textarea rows="2" id="input'+i+'" '+(i===0?'readonly inputmode="none"':'')+' placeholder="'+i18n[selected[i]].placeholder+'"></textarea><button class="send" type="submit" aria-label="'+t('send')+'">↑</button></form>'+(i===0?'<div id="far-keyboard" class="far-keyboard" role="group" hidden></div>':'')+'</section>';}
function selector(i){return '<section class="selector '+(i===0?'up':'')+'"><select aria-label="'+t('interface')+' '+(i+1)+'" data-lang="'+i+'">'+options(selected[i],selected[1-i])+'</select><button type="button" class="mic" aria-label="'+t('start')+'">🎙</button><button type="button" class="erase" aria-label="'+t('clear')+'" title="'+t('clear')+'">'+eraser+'</button><button type="button" class="auto-speaker" aria-pressed="false">'+speakerIcon(true)+'</button><button type="button" class="gear" aria-label="'+t('settings')+'">⚙</button></section>';}
function render(){
 farKeyboard?.close();
 app.innerHTML=pane(0)+selector(0)+selector(1)+pane(1);
 for(let i=0;i<2;i++){
  const input=document.querySelector('#input'+i);input.value=drafts[i];input.addEventListener('input',()=>drafts[i]=input.value);
  document.querySelector('[data-lang="'+i+'"]').addEventListener('change',async e=>{const lang=e.target.value;if(listening)await stopMic(false);clearConversation();selected[i]=lang;save('languages',selected);if(speechAuto&&!autoReady())setSpeechAuto(false);render();});
 }
 const topInput=document.querySelector('#input0'),topForm=topInput.closest('form');
 farKeyboard=new FarSideKeyboard({container:document.querySelector('#far-keyboard'),input:topInput,app,lang:selected[0],onChange:value=>drafts[0]=value,onSubmit:()=>typeof topForm.requestSubmit==='function'?topForm.requestSubmit():topForm.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))});
 document.querySelector('#input1').addEventListener('focus',()=>farKeyboard?.close());
 app.querySelectorAll('form').forEach(f=>f.addEventListener('submit',e=>{e.preventDefault();if(savingConversation||!foreground)return;unlockSpeech();const i=+f.dataset.side,text=drafts[i].trim();if(i===0)farKeyboard?.close();if(!text)return;if(!loaded()){openSettings();return;}drafts[i]='';const input=document.querySelector('#input'+i);input.value='';input.setSelectionRange(0,0);void translateTurn(selected[i],text,epoch);}));
 app.querySelectorAll('.gear').forEach(b=>b.onclick=openSettings);app.querySelectorAll('.mic').forEach(b=>b.onclick=toggleMic);app.querySelectorAll('.erase').forEach(b=>b.onclick=requestClear);app.querySelectorAll('.auto-speaker').forEach(b=>b.onclick=toggleSpeechAuto);
 updateHistory();setStatus(loaded()?t('offline'):t('need'));updateButtons();
}
function updateHistory(){
 for(let i=0;i<2;i++){
  const history=document.querySelector('#history'+i);history.replaceChildren();
  for(const turn of turns){
   const isSource=turn.source===selected[i],lang=selected[i],text=isSource?turn.text:turn.translation;
   const p=document.createElement('p');p.className=isSource?'source':'translated';
   const content=document.createElement('span');content.className='message-text';content.textContent=text??'…';p.append(content);
   if(text&&(isSource||!turn.translationError)){
    const button=document.createElement('button');button.type='button';button.disabled=savingConversation;button.className='message-speaker';button.innerHTML=speakerIcon();
    button.setAttribute('aria-label',t('play')+' · '+languages[lang]);button.title=t('play');button.onclick=()=>speakMessage(lang,text);p.append(button);
   }
   history.append(p);
  }
  if(liveDraft?.lang===selected[i]&&liveDraft.text){const p=document.createElement('p');p.className='source live-draft';p.textContent=liveDraft.text+' …';history.append(p);}
  history.scrollTop=history.scrollHeight;
 }
}
function setStatus(message){for(const el of app.querySelectorAll('.selector')){let span=el.querySelector('.status');if(!span){span=document.createElement('small');span.className='status';el.append(span);}span.textContent=message;}}
function updateButtons(){app.querySelectorAll('.auto-speaker').forEach(b=>{b.innerHTML=speakerIcon(!speechAuto);b.classList.toggle('enabled',speechAuto);b.setAttribute('aria-pressed',String(speechAuto));b.setAttribute('aria-label',speechAuto?t('autoOn'):t('autoOff'));b.title=speechAuto?t('autoOn'):t('autoOff');});app.querySelectorAll('.mic').forEach(b=>{b.textContent='🎙';b.classList.toggle('live',listening);b.disabled=stopping||savingConversation||!foreground;b.setAttribute('aria-pressed',String(listening));b.setAttribute('aria-label',micWanted?t('stop'):t('start'));});app.querySelectorAll('select').forEach(e=>e.disabled=savingConversation||listening||starting||stopping||busy>0);app.querySelectorAll('.erase').forEach(b=>b.disabled=savingConversation||(saveConversation&&starting));app.querySelectorAll('.gear,.auto-speaker,.send,textarea,.message-speaker').forEach(e=>e.disabled=savingConversation);}
async function requestClear(){
 if(savingConversation)return;
 if(!saveConversation){clearConversation();return true;}
 if(starting)return false;
 savingConversation=true;farKeyboard?.close();mic.pauseForExport(true);player.clear();updateButtons();
 const controls=[...settings.querySelectorAll('button,select,input')].map(e=>[e,e.disabled]);
 controls.forEach(([e])=>e.disabled=true);
 setStatus(t('saveWorking'));
 try{
  // Finish active recognition and queued translations before taking the snapshot.
  await asrQueue;
  await mt.queue;
  const result=await exportBeforeClear(turns,t('noTranslation'),saveTranscript,clearConversation);
  if(result)setStatus(t('saveDone')+': '+result.name);
  return true;
 }catch(e){
  setStatus(t('saveError'));
  const field=settings.querySelector('#download-status');
  if(settings.open&&field)field.textContent=t('saveError');
  return false;
 }finally{
  mic.pauseForExport(false);savingConversation=false;updateButtons();if(micWanted&&foreground&&!listening)void startMic();
  controls.forEach(([e,wasDisabled])=>e.disabled=wasDisabled);
 }
}
function clearConversation(){
 // A clear must invalidate asynchronous results; model caches and settings
 // are deliberately untouched, and a listening microphone can stay running.
 epoch++;if(starting){startGeneration++;starting=false;mic.stop(false);}farKeyboard?.close();player.clear();speechTrace=[];renderSpeechTrace();turns=[];drafts=['',''];liveDraft=null;busy=0;mic.discard();speechEngine.reset(Error('Conversation cleared'));mt.reset();asrQueue=Promise.resolve();
 for(let i=0;i<2;i++){const field=document.querySelector('#input'+i);if(field)field.value='';}
 updateHistory();updateButtons();setStatus(listening?t('listening'):loaded()?t('offline'):t('need'));if(micWanted&&foreground&&!listening&&!savingConversation)void startMic();
}
async function translateTurn(source,text,g){
 if(g!==epoch||!loaded())return;const other=selected.find(v=>v!==source);if(!other)return;
 busy++;updateButtons();const turn={source,text,translation:null,timestamp:Date.now()};turns.push(turn);updateHistory();
 try{
  setStatus(source+' → '+other+' · '+(ui==='ru'?'Перевожу':ui==='es'?'Traduciendo':'Translating'));
  const result=await mt.translate(source,other,text);if(g!==epoch)return;turn.translation=result;
  if(foreground&&!savingConversation&&speechAuto&&installedVoices.includes(other))void player.speak(other,result,true);
  setStatus(listening?t('listening'):t('offline'));
 }catch(e){if(g===epoch){turn.translationError=true;turn.translation=t('error')+': '+e.message;setStatus(e.message);}}
 finally{if(g===epoch){busy--;updateButtons();updateHistory();}}
}
function enqueueSpeech(g,work){
 const a=asrGeneration;
 asrQueue=asrQueue.then(async()=>{if(g===epoch&&a===asrGeneration)await work(a);}).catch(e=>{if(g===epoch&&a===asrGeneration&&foreground){if(listening&&micWanted)recoverCapture(e);else setStatus(e.message);}});
}
function applySpeechResult(result,g,a){
 if(g!==epoch||a!==asrGeneration)return;
 for(const item of result.completed||[]){
  if(selected.includes(item.lang)&&item.text?.trim())void translateTurn(item.lang,item.text,g);
 }
 liveDraft=selected.includes(result.lang)&&result.text?result:null;updateButtons();updateHistory();
}
function captureChunk(pcm,id,serial){
 if(!foreground)return;
 const g=epoch,turn=serial+':'+id+':'+g,languages=[...selected];
 enqueueSpeech(g,async a=>{
  const result=await call('streamPush',{turn,pcm,languages},[pcm.buffer]);applySpeechResult(result,g,a);
 });
}
function captureEnd(_pcm,id,serial){
 if(!foreground)return;
 const g=epoch,turn=serial+':'+id+':'+g,languages=[...selected];
 enqueueSpeech(g,async a=>applySpeechResult(await call('streamFinish',{turn,languages}),g,a));
}
function resetCapture(){
 asrGeneration++;asrQueue=Promise.resolve();liveDraft=null;
 if(!installing)speechEngine.reset(Error('Capture paused'));
 updateHistory();
}
function stopMic(finalize=true,preserveIntent=false){
 if(!preserveIntent)micWanted=false;
 startGeneration++;const wasStarting=starting;
 listening=false;starting=false;stopping=true;updateButtons();
 try{
  mic.stop(finalize);
  if(!finalize||wasStarting)resetCapture();
  setStatus(!foreground&&micWanted?t('paused'):t('offline'));
 }catch(e){setStatus(e.message);}
 finally{stopping=false;updateButtons();}
}
function recoverCapture(error){
 // A failed/expired engine request or dead input must not poison the next
 // utterance. Try a fresh capture/engine once, then expose the failure.
 if(captureRecovery>0){
  captureRecovery--;addSpeechTrace({event:'capture-restart'});stopMic(false,true);void startMic();
 }else{stopMic(false);setStatus(error.message);}
}
async function startMic(){
 if(!foreground||!micWanted||listening||starting||stopping||savingConversation)return;
 if(!loaded()){micWanted=false;openSettings();return;}
 const token=++startGeneration,g=epoch,serial=++micSerial;
 const current=()=>token===startGeneration&&g===epoch&&foreground&&micWanted;
 starting=true;updateButtons();
 try{
  setStatus(t('loading'));
  await call('prepare',{languages:[...selected]});
  if(!current())return;
  const started=await mic.start((pcm,id)=>captureEnd(pcm,id,serial),e=>{
   if(token===startGeneration&&foreground&&micWanted)recoverCapture(e);
  },(pcm,id)=>captureChunk(pcm,id,serial));
  if(!current()||!started)return;
  addSpeechTrace({event:'capture',sampleRate:mic.ctx.sampleRate});
  listening=true;setStatus(t('listening'));
 }catch(e){
  if(current()){
   micWanted=false;mic.stop(false);
   setStatus(e.name==='NotAllowedError'?(ui==='ru'?'Нет доступа к микрофону. Проверьте разрешения Android.':ui==='es'?'Sin permiso de micrófono. Revisá los permisos.':'Microphone permission denied. Check app permissions.'):e.message);
  }
 }finally{if(token===startGeneration){starting=false;updateButtons();}}
}
async function toggleMic(){
 unlockSpeech();
 if(stopping||savingConversation||!foreground)return;
 if(micWanted||listening||starting){stopMic();return;}
 micWanted=true;captureRecovery=1;await startMic();
}
function onForeground(active){
 foreground=active;
 addSpeechTrace({event:active?'foreground':'background'});
 if(!active){
  farKeyboard?.close();player.suspend();mt.suspend();
  // Discard only the unfinished audio/draft. Completed conversation and queued
  // translations survive. Capture is never active in the background.
  stopMic(false,true);
 }else{
  mt.resume();captureRecovery=1;updateButtons();
  if(micWanted)void startMic();
  else setStatus(loaded()?t('offline'):t('need'));
 }
}
function openSettings(){
 if(busy>0||starting||stopping||savingConversation)return;farKeyboard?.close();player.clear();if(listening)void stopMic();
 settings.innerHTML='<h2>'+t('settings')+'</h2><label>'+t('interface')+'<select id="ui">'+options(ui)+'</select></label><label class="save-conversation">'+t('saveConversation')+'<input id="save-conversation" type="checkbox" '+(saveConversation?'checked':'')+'></label><p class="note">'+t('saveNote')+'</p><h3>'+t('models')+'</h3><p class="note">'+t('info')+'</p><div id="pairs"></div><h3>'+t('voiceModels')+'</h3><p class="note">'+t('voiceNote')+'</p><div id="voices"></div><p id="download-status" role="status"></p><details class="speech-diagnostics"><summary>'+t('diagnostic')+'</summary><p class="note">'+t('diagNote')+'</p><pre id="speech-trace"></pre></details><button id="clear">'+t('clear')+'</button><button id="close">'+t('close')+'</button>';
 document.querySelector('#save-conversation').onchange=e=>{saveConversation=e.target.checked;save('saveConversation',saveConversation);updateButtons();};
 document.querySelector('#ui').onchange=e=>{ui=e.target.value;save('ui',ui);render();openSettings();};
 const pairs=document.querySelector('#pairs');for(const p of [['ru','es'],['ru','en'],['es','en']]){
  const row=document.createElement('div');row.className='pack';const label=document.createElement('span');label.textContent=languages[p[0]]+' ↔ '+languages[p[1]];
  const b=document.createElement('button');b.textContent=installed.includes(pairKey(...p))?t('repair'):t('install');
  b.onclick=async()=>{installing=true;for(const btn of settings.querySelectorAll('button,select'))btn.disabled=true;setStatus(t('loading'));document.querySelector('#download-status').textContent=t('loading');try{await call('install',{languages:p});installed=[...new Set([...installed,pairKey(...p)])];save('installed',installed);render();openSettings();}catch(e){document.querySelector('#download-status').textContent=e.message;for(const btn of settings.querySelectorAll('button,select'))btn.disabled=false;}finally{installing=false;}};
  row.append(label,b);pairs.append(row);
 }
 const voiceRows=document.querySelector('#voices');
 for(const [lang,voice] of Object.entries(voices)){
  const row=document.createElement('div');row.className='pack';
  const label=document.createElement('span');label.textContent=languages[lang]+' · '+voice.name.split('-')[1]+' · '+Math.ceil(voice.size/1000000)+' MB';
  const b=document.createElement('button');b.textContent=installedVoices.includes(lang)?t('ready'):t('install');
  b.disabled=installedVoices.includes(lang);
  b.onclick=async()=>{
   for(const btn of settings.querySelectorAll('button,select'))btn.disabled=true;
   setStatus(t('loading'));document.querySelector('#download-status').textContent=t('loading');
   try{await installVoice(lang,onProgress);await refreshVoices();openSettings();}
   catch(e){document.querySelector('#download-status').textContent=e.message;for(const btn of settings.querySelectorAll('button,select'))btn.disabled=false;}
  };
  row.append(label,b);voiceRows.append(row);
 }
 renderSpeechTrace();
 document.querySelector('#clear').onclick=async()=>{if(await requestClear())settings.close();};document.querySelector('#close').onclick=()=>settings.close();if(!settings.open)settings.showModal();
}
// Clicking the other side, a selector, or a history closes the far-side
// keyboard without stealing the nearby speaker's normal system IME.
app.addEventListener('click',e=>{
 if(farKeyboard?.visible&&!e.composedPath().includes(farKeyboard.container)&&!e.composedPath().includes(farKeyboard.input.closest('form')))farKeyboard.close();
});
render();void refreshVoices().catch(e=>setStatus(t('ttsError')+': '+e.message));
bindForeground(onForeground);if(!foreground)mt.suspend();
