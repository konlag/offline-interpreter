import {isTransientLocalError} from './offline-assets.js';
// Each engine owns its own timeout and pending jobs. A failed translator
// can be replaced without discarding speech recognition or model downloads.
export class EngineRPC {
 constructor(makeWorker,onProgress=()=>{},onTrace=()=>{}){this.makeWorker=makeWorker;this.onProgress=onProgress;this.onTrace=onTrace;this.serial=0;this.pending=new Map();this.worker=null;}
 ensure(){
  if(this.worker)return;
  const w=this.worker=this.makeWorker();
  w.onmessage=({data:d})=>{if(this.worker!==w)return;if(d.type==='progress'){this.onProgress(d.message);return;}if(d.type==='speechTrace'){this.onTrace(d.event);return;}const p=this.pending.get(d.id);if(!p)return;clearTimeout(p.timer);this.pending.delete(d.id);d.error?p.reject(Error(d.error)):p.resolve(d.result);};
  w.onerror=e=>{if(this.worker===w)this.reset(Error(e.message||'Engine worker failed'));};
  w.onmessageerror=()=>{if(this.worker===w)this.reset(Error('Engine worker message failed'));};
 }
 reset(error=Error('Engine restarted')){
  const w=this.worker;this.worker=null;w?.terminate();if(w)this.onTrace({event:'worker-reset'});
  for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(error);}
  this.pending.clear();
 }
 call(type,args={},transfer=[],timeout=90000){
  this.ensure();return new Promise((resolve,reject)=>{
   const id=++this.serial,timer=setTimeout(()=>this.reset(Error('Engine timeout')),timeout);
   this.pending.set(id,{resolve,reject,timer});
   try{this.worker.postMessage({id,type,...args},transfer);}
   catch(e){clearTimeout(timer);this.pending.delete(id);reject(e);}
  });
 }
}
export class TranslationRouter {
 constructor(makeRpc){this.makeRpc=makeRpc;this.rpc=null;this.direction=null;this.queue=Promise.resolve();this.generation=0;this.lifecycle=0;this.suspended=false;this.waiters=new Set();}
 wake(){for(const wake of this.waiters)wake();this.waiters.clear();}
 release(){this.rpc?.reset();this.rpc=null;this.direction=null;}
 suspend(){if(this.suspended)return;this.suspended=true;this.lifecycle++;this.release();}
 resume(){if(!this.suspended)return;this.suspended=false;this.wake();}
 reset(){this.generation++;this.release();this.queue=Promise.resolve();this.wake();}
 async waitActive(generation){
  while(this.suspended&&generation===this.generation)await new Promise(resolve=>this.waiters.add(resolve));
  if(generation!==this.generation)throw Error('Conversation cleared');
 }
 translate(from,to,text){
  const generation=this.generation;
  const work=this.queue.then(async()=>{
   const direction=from+'-'+to;
   let attempt=0;
   while(true){
    await this.waitActive(generation);
    if(this.suspended)continue;
    if(this.direction!==direction||!this.rpc){this.release();this.rpc=this.makeRpc();this.direction=direction;}
    const rpc=this.rpc,lifecycle=this.lifecycle;
    try{
     const result=await rpc.call('translate',{from,to,text});
     if(generation!==this.generation)throw Error('Conversation cleared');
     if(lifecycle!==this.lifecycle)continue;
     return result;
    }catch(e){
     if(generation!==this.generation)throw Error('Conversation cleared');
     if(lifecycle!==this.lifecycle)continue;
     if(this.rpc===rpc)this.release();
     if(attempt++===0&&isTransientLocalError(e))continue;
     throw e;
    }
   }
  });
  this.queue=work.catch(()=>{});
  return work;
 }
}
