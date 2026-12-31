// Native activity events cover a WebView which fails to emit visibilitychange.
// Document visibility is also required: native events cannot restart hidden capture.
export class ForegroundLifecycle {
 constructor(onChange,visible=true){this.onChange=onChange;this.visible=visible;this.nativeActive=true;this.active=visible;}
 setVisible(value){this.visible=!!value;this.update();}
 setNativeActive(value){this.nativeActive=!!value;this.update();}
 update(){const active=this.visible&&this.nativeActive;if(active===this.active)return;this.active=active;this.onChange(active);}
}
export function bindForeground(onChange,doc=document,win=window){
 const lifecycle=new ForegroundLifecycle(onChange,!doc.hidden);
 doc.addEventListener('visibilitychange',()=>lifecycle.setVisible(!doc.hidden));
 win.addEventListener('pagehide',()=>lifecycle.setVisible(false));
 win.addEventListener('pageshow',()=>lifecycle.setVisible(!doc.hidden));
 win.addEventListener('interpreter-native-lifecycle',e=>{
  if(typeof e.detail?.active!=='boolean')return;
  // Sync the current document state before applying the native event.
  if(e.detail.active)lifecycle.setVisible(!doc.hidden);
  lifecycle.setNativeActive(e.detail.active);
 });
 return lifecycle;
}
// A suspended WebView may never settle a Web Audio promise. Do not leave UI
// permanently disabled if the browser refuses to start a new audio context.
export function withDeadline(promise,ms,message){
 let timer;
 return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms);})]).finally(()=>clearTimeout(timer));
}
export function closeAudioContext(ctx){
 if(!ctx||ctx.state==='closed')return;
 try{void Promise.resolve(ctx.close()).catch(()=>{});}catch{}
}
