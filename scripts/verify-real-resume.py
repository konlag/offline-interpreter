"""Run real pinned WASM models in Chromium, replacing only device audio I/O.
Serve dist on localhost:8790. See README for fixture preparation."""
import os
from playwright.sync_api import sync_playwright
url='http://127.0.0.1:8790'
init=r"""
window.fixture={tracks:[],processors:[],workers:[],played:[]};
const m=fixture;
class Track extends EventTarget{constructor(){super();this.readyState='live';m.tracks.push(this)}stop(){this.readyState='ended'}}
Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>({getTracks:((track)=>()=>[track])(new Track())})}});
const node=()=>({connect(){},disconnect(){},gain:{value:0}});
window.AudioContext=class {
 constructor(){this.state='suspended';this.sampleRate=16000;this.destination=node()}
 async resume(){this.state='running'} close(){this.state='closed';return new Promise(()=>{})}
 createMediaStreamSource(){return node()}
 createScriptProcessor(){const p=node();m.processors.push(p);return p} createGain(){return node()}
 createBuffer(n,len,rate){return {rate,samples:new Float32Array(len),copyToChannel(s){this.samples.set(s)}}}
 createBufferSource(){return {...node(),start(){m.played.push({rate:this.buffer.rate,samples:this.buffer.samples});setTimeout(()=>this.onended?.(),10)},stop(){this.onended?.()}}}
};
const NativeWorker=window.Worker;
window.Worker=class extends NativeWorker {
 constructor(url,options){super(url,options);this.label=''+url;this.dead=false;m.workers.push(this)}
 terminate(){this.dead=true;super.terminate()}
};
m.native=active=>window.dispatchEvent(new CustomEvent('interpreter-native-lifecycle',{detail:{active}}));
m.feed=(i,partial=false)=>{
 const sample=m.played[i],p=m.processors.at(-1),n=Math.floor(sample.samples.length*16000/sample.rate);
 const resampled=new Float32Array(n);
 for(let j=0;j<n;j++){const x=j*sample.rate/16000,k=Math.floor(x);resampled[j]=sample.samples[k]*(1-(x-k))+(sample.samples[Math.min(k+1,sample.samples.length-1)]||0)*(x-k)}
 const frames=Math.ceil(n/4096);const max=partial?Math.min(3,frames):frames+4;
 for(let j=0;j<max;j++){const frame=new Float32Array(4096);if(j<frames)frame.set(resampled.subarray(j*4096,(j+1)*4096));p.onaudioprocess?.({inputBuffer:{getChannelData:()=>frame}})}
};
"""
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROME'),args=['--no-sandbox','--disable-dev-shm-usage','--single-process'])
 page=b.new_page(viewport={'width':390,'height':800},is_mobile=True,has_touch=True)
 page.add_init_script(init)
 page.set_default_timeout(120000)
 errors=[];remote=[];page.on('pageerror',lambda e: errors.append(str(e)))
 def route(r):
  if r.request.url.startswith(url):r.continue_()
  else: remote.append(r.request.url);r.abort()
 page.route('**/*',route)
 page.goto(url+'/test-fixtures/seed.html')
 page.evaluate("""async()=>{
  const files=await(await fetch('/test-fixtures/manifest.json')).json();
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('offline-models-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('files');r.onsuccess=()=>resolve(r.result);r.onerror=reject});
  for(const f of files){
   const blob=await(await fetch('/test-fixtures/'+f.file)).blob();
   await new Promise((resolve,reject)=>{const t=db.transaction('files','readwrite');t.objectStore('files').put({blob,headers:[]},f.url);t.oncomplete=resolve;t.onerror=reject});
  }db.close();localStorage.setItem('installed',JSON.stringify(['es-ru']));
 }""")
 print('All real models cached, external network blocked',flush=True)
 page.goto(url)
 def submit(side,text):
  page.evaluate("""([side,text])=>{const input=document.querySelector('#input'+side);input.value=text;input.dispatchEvent(new Event('input'));document.querySelector('form[data-side="'+side+'"]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))}""",[side,text])
 def completed(side,count):
  page.wait_for_function("""([side,count])=>{let rows=[...document.querySelectorAll('#history'+side+' .translated .message-text')];return rows.length>=count&&rows.every(r=>r.textContent!=='…'&&!r.textContent.startsWith('Ошибка'))}""",arg=[side,count],timeout=90000)
 def speak(side,idx_expected):
  page.locator('#history'+str(side)+' .source .message-speaker').last.tap()
  page.wait_for_function('n=>fixture.played.length>=n',arg=idx_expected,timeout=90000)
  print('real TTS samples',page.evaluate('n=>({samples:fixture.played[n-1].samples.length,rate:fixture.played[n-1].rate})',idx_expected),flush=True)
 def live():page.wait_for_function("document.querySelectorAll('.mic.live').length===2",timeout=90000)
 def off():page.wait_for_function("document.querySelectorAll('.mic.live').length===0")
 def history():return page.evaluate("()=>[...document.querySelectorAll('.history')].map(x=>x.innerText)")
 submit(1,'Добрый день, как ваши дела? Сегодня очень хорошая погода.')
 completed(0,1);print('RU->ES',history(),flush=True);speak(1,1)
 submit(0,'Hola, muchas gracias. Hoy hace muy buen tiempo.')
 completed(1,1);print('ES->RU',history(),flush=True);speak(0,2)
 page.locator('.mic').last.tap();live();page.wait_for_timeout(400)
 page.evaluate('fixture.feed(0,true);fixture.native(false)');off()
 # The old real worker was terminated, no microphone left in the background.
 assert page.evaluate("fixture.tracks.every(t=>t.readyState==='ended')")
 page.evaluate('fixture.native(true)');live()
 page.evaluate('fixture.feed(1)');completed(1,2)
 print('ASR ES after foreground',history(),flush=True)
 page.evaluate('fixture.native(false)');off()
 page.evaluate('fixture.native(true)');live()
 page.evaluate('fixture.feed(0)');completed(0,2)
 print('ASR RU after second foreground',history(),flush=True)
 # A real local translator gets interrupted and must produce result on return.
 submit(1,'Мне нужно купить продукты в магазине.')
 page.evaluate('fixture.native(false)');off()
 page.wait_for_timeout(100);page.evaluate('fixture.native(true)');live();completed(0,3)
 print('Translation after interruption',history(),flush=True)
 speak(1,3)
 page.locator('.mic').last.tap();off()
 assert not errors,errors
 assert not remote,remote
 print('PASS real ASR, both translations, local voice synthesis, three background/foreground cycles, no remote requests',flush=True)
 print(page.evaluate("fixture.workers.map(w=>({name:w.label.split('/').pop(),dead:w.dead}))"),flush=True)
 b.close()
