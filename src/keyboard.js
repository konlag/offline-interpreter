// The far-side input uses its own in-app keyboard, not the device-wide IME.
// Keys and text remain local. Layout and editing logic are separate from DOM.
const letters={
 ru:['йцукенгшщзхъ','фывапролджэ','ячсмитьбюё'],
 es:['qwertyuiop','asdfghjklñ','zxcvbnm'],
 en:['qwertyuiop','asdfghjkl','zxcvbnm']
};
const labels={
 ru:{shift:'Регистр',backspace:'Удалить',symbols:'Цифры и знаки',letters:'Буквы',space:'Пробел',left:'Курсор влево',right:'Курсор вправо',send:'Перевести',close:'Скрыть клавиатуру',keyboard:'Клавиатура'},
 es:{shift:'Mayúsculas',backspace:'Borrar',symbols:'Números y símbolos',letters:'Letras',space:'Espacio',left:'Cursor a la izquierda',right:'Cursor a la derecha',send:'Traducir',close:'Ocultar teclado',keyboard:'Teclado'},
 en:{shift:'Shift',backspace:'Delete',symbols:'Numbers and symbols',letters:'Letters',space:'Space',left:'Cursor left',right:'Cursor right',send:'Translate',close:'Hide keyboard',keyboard:'Keyboard'}
};
const key=(value,label=value,weight=1,action=null)=>({value,label,weight,action});
const action=(name,label,weight=1)=>key(name,label,weight,name);
export function keyboardRows(language,mode='letters',shift='off'){
 const lang=letters[language]?language:'en',upper=shift!=='off';
 const chars=string=>Array.from(upper&&mode==='letters'?string.toUpperCase():string,c=>key(c));
 const shiftKey=action('shift',shift==='locked'?'⇪':'⇧',1.2),del=action('backspace','⌫',1.3);
 let rows;
 if(mode==='symbols'){
  rows=[chars('1234567890'),chars('@#$%&-+()/'),[...chars(':;!?¿¡=_"\''),del]];
 }else{
  const r=letters[lang];
  rows=[chars(r[0]),chars(r[1]),[shiftKey,...chars(r[2]),del]];
  if(lang==='es')rows.unshift(chars('áéíóúü¿¡'));
 }
 rows.push([
  action('mode',mode==='symbols'?(lang==='ru'?'АБВ':'ABC'):'?123',1.5),
  key(','),action('left','←'),action('space',labels[lang].space,3.2),action('right','→'),
  key('.'),action('send','↵',1.3),action('close','⌄',1.2)
 ]);
 return rows;
}
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
function graphemeBoundaries(value){
 if(typeof Intl.Segmenter==='function')return [...Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(value),v=>v.index),value.length];
 const result=[0];let i=0;for(const ch of value){i+=ch.length;result.push(i);}return result;
}
export function editText(value,start,end,command,insert=''){
 const n=value.length,a=clamp(start??n,0,n),b=clamp(end??a,a,n),bounds=graphemeBoundaries(value);
 const prev=()=>bounds.filter(x=>x<a).at(-1)??0;
 const next=()=>bounds.find(x=>x>b)??n;
 if(command==='left'){const p=a!==b?a:prev();return {value,start:p,end:p};}
 if(command==='right'){const p=a!==b?b:next();return {value,start:p,end:p};}
 if(command==='backspace'){const p=a!==b?a:prev();return {value:value.slice(0,p)+value.slice(b),start:p,end:p};}
 const out=value.slice(0,a)+insert+value.slice(b),p=a+insert.length;
 return {value:out,start:p,end:p};
}

export class FarSideKeyboard {
 constructor({container,input,app,lang,onChange,onSubmit}){
  Object.assign(this,{container,input,app,lang,onChange,onSubmit});this.visible=false;this.shift='off';this.mode='letters';
  input.readOnly=true;input.inputMode='none';
  container.hidden=true;container.setAttribute('aria-label',labels[lang].keyboard);
  input.setAttribute('aria-controls',container.id);input.setAttribute('aria-expanded','false');
  // Wait for the completed click before expanding the pane; doing this on
  // focus changes the touch target mid-gesture. readonly + inputmode=none
  // suppresses the OS IME on both WebViews.
  input.addEventListener('click',()=>this.open());
  input.addEventListener('keydown',e=>this.handlePhysicalKey(e));
  // Do not steal the textarea selection when a virtual key is tapped.
  // Prevent mouse-down only; touch click stays native and accessible.
  container.addEventListener('mousedown',e=>{if(e.target.closest('button'))e.preventDefault();});
  container.addEventListener('click',e=>{const b=e.target.closest('button[data-key]');if(b)this.press(b.dataset.key,b.dataset.action||null);});
 }
 open(){
  if(this.visible)return;
  this.visible=true;this.mode='letters';this.shift=this.input.value?'off':'once';
  this.container.hidden=false;this.app.classList.add('far-keyboard-open');
  this.input.setAttribute('aria-expanded','true');
  this.render();
  const history=this.app.querySelector('#history0');if(history)history.scrollTop=history.scrollHeight;
 }
 close(){
  if(!this.visible)return;
  this.visible=false;this.container.hidden=true;this.app.classList.remove('far-keyboard-open');this.input.setAttribute('aria-expanded','false');
  if(document.activeElement===this.input)this.input.blur();
 }
 render(){
  this.container.replaceChildren();
  for(const row of keyboardRows(this.lang,this.mode,this.shift)){
   const div=document.createElement('div');div.className='far-keyboard-row';
   for(const k of row){
    const button=document.createElement('button');button.type='button';button.className='far-key';
    if(k.action)button.classList.add('far-key-action');
    if(k.action==='space')button.classList.add('far-key-space');
    if(k.action==='send')button.classList.add('far-key-send');
    if(k.action==='shift'&&this.shift!=='off')button.classList.add('far-key-active');
    button.style.flexGrow=k.weight;button.textContent=k.label;button.dataset.key=k.value;
    if(k.action){button.dataset.action=k.action;button.setAttribute('aria-label',k.action==='mode'?labels[this.lang][this.mode==='letters'?'symbols':'letters']:labels[this.lang][k.action]);}
    if(k.action==='shift')button.setAttribute('aria-pressed',String(this.shift!=='off'));
    div.append(button);
   }
   this.container.append(div);
  }
 }
 edit(command,insert=''){
  const text=this.input.value,start=this.input.selectionStart??text.length,end=this.input.selectionEnd??start;
  const result=editText(text,start,end,command,insert);
  this.input.value=result.value;this.input.setSelectionRange(result.start,result.end);this.onChange(result.value);
 }
 press(value,kind){
  if(kind==='close'){this.close();return;}
  if(kind==='send'){this.onSubmit();return;}
  if(kind==='mode'){this.mode=this.mode==='letters'?'symbols':'letters';this.render();return;}
  if(kind==='shift'){this.shift=this.shift==='off'?'once':this.shift==='once'?'locked':'off';this.render();return;}
  if(kind==='left'||kind==='right'||kind==='backspace'){this.edit(kind);return;}
  this.edit('insert',kind==='space'?' ':value);
  if(this.mode==='letters'&&this.shift==='once'&&!kind&&/^\p{L}$/u.test(value)){this.shift='off';this.render();}
 }
 handlePhysicalKey(e){
  if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing)return;
  if(e.key!=='Escape'&&!this.visible)this.open();
  if(e.key==='Escape'){e.preventDefault();this.close();return;}
  if(e.key==='Enter'){e.preventDefault();this.onSubmit();return;}
  if(e.key==='Backspace'){e.preventDefault();this.edit('backspace');return;}
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();this.edit(e.key==='ArrowLeft'?'left':'right');return;}
  if(Array.from(e.key).length===1){e.preventDefault();this.edit('insert',e.key);}
 }
}
