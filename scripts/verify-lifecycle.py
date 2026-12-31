"""Exercise the built UI with fake audio/ASR/translation; no network or phone OS needed.
Run after `npm run build` (or `npx vite build` for mock-only assets).
Serve dist on localhost:8790, then CHROME=/path/to/chromium python scripts/verify-lifecycle.py.
"""
import os
from playwright.sync_api import sync_playwright

init = r"""
localStorage.setItem('installed', JSON.stringify(['es-ru']));
window.mock = {tracks:[],processors:[],workers:[],calls:[],holdTranslation:false,holdMic:false,late:null,lang:'ru',text:'Привет'};
const m=window.mock;
class Track extends EventTarget {
  constructor(){super();this.readyState='live';m.tracks.push(this)}
  stop(){this.readyState='ended'}
}
Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:()=>{
  const track=new Track(),stream={getTracks:()=>[track]};
  if(m.holdMic){m.holdMic=false;return new Promise(r=>m.late=()=>r(stream))}
  return Promise.resolve(stream)
}}});
const node=()=>({connect(){},disconnect(){},gain:{value:0}});
window.AudioContext=class{
 constructor(){this.state='suspended';this.sampleRate=16000;this.destination=node()}
 resume(){this.state='running';return Promise.resolve()}
 close(){this.state='closed';return new Promise(()=>{})} // real failure mode: no settlement
 createMediaStreamSource(){return node()}
 createScriptProcessor(){const p=node();m.processors.push(p);return p}
 createGain(){return node()}
};
window.Worker=class{
 constructor(url){this.url=''+url;this.terminated=false;m.workers.push(this)}
 terminate(){this.terminated=true}
 postMessage(d){
   m.calls.push({type:d.type,text:d.text,worker:m.workers.indexOf(this)});
   if(d.type==='translate'&&m.holdTranslation){m.holdTranslation=false;return}
   const result=d.type==='streamPush'?{lang:m.lang,text:m.text,completed:[]}:
     d.type==='streamFinish'?{lang:null,text:'',completed:[{lang:m.lang,text:m.text}]}:
     d.type==='translate'?'MT: '+d.text:true;
   setTimeout(()=>{if(!this.terminated)this.onmessage?.({data:{id:d.id,result}})},1);
 }
};
m.frames=(loud,silent)=>{
 const p=m.processors.at(-1);
 for(let i=0;i<loud+silent;i++)p.onaudioprocess?.({inputBuffer:{getChannelData:()=>new Float32Array(4096).fill(i<loud?.05:0)}});
};
m.native=active=>window.dispatchEvent(new CustomEvent('interpreter-native-lifecycle',{detail:{active}}));
"""
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROME'), args=['--no-sandbox','--disable-dev-shm-usage','--single-process'])
    page=browser.new_page(viewport={'width':390,'height':800},is_mobile=True,has_touch=True)
    page.add_init_script(init)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://127.0.0.1:8790/') else r.abort())
    page.goto('http://127.0.0.1:8790')
    ev=page.evaluate
    live=lambda:page.wait_for_function("document.querySelectorAll('.mic.live').length===2")
    off=lambda:page.wait_for_function("document.querySelectorAll('.mic.live').length===0")
    mic=page.locator('.mic').last
    mic.tap();live()
    ev("mock.frames(4,4)")
    page.wait_for_function("document.querySelector('#history0').innerText.includes('MT: Привет')")
    ev("mock.text='unfinished';mock.frames(3,0)")
    page.wait_for_selector('.live-draft')
    ev("mock.native(false)");off()
    assert ev("mock.tracks.every(t=>t.readyState==='ended')")
    assert page.locator('.live-draft').count()==0
    assert "MT: Привет" in page.locator('#history0').inner_text()
    ev("mock.native(true)");live()
    assert ev("mock.tracks.filter(t=>t.readyState==='live').length===1")
    ev("mock.lang='es';mock.text='Hola';mock.frames(4,4)")
    page.wait_for_function("document.querySelector('#history1').innerText.includes('MT: Hola')")
    for _ in range(3):
        ev("mock.native(false)");off()
        ev("mock.native(true)");live()
        assert ev("mock.tracks.filter(t=>t.readyState==='live').length===1")
    mic.tap();off()
    ev("mock.native(false);mock.native(true)")
    page.wait_for_timeout(100)
    assert ev("mock.tracks.every(t=>t.readyState==='ended')")
    # Manually submitted translation stalls during suspend, retries once on return.
    ev("mock.holdTranslation=true")
    page.locator('#input1').fill('Перевод после фона')
    page.locator('form[data-side="1"] .send').tap()
    page.wait_for_function("mock.calls.some(x=>x.type==='translate'&&x.text==='Перевод после фона')")
    ev("mock.native(false);mock.native(true)")
    page.wait_for_function("document.querySelector('#history0').innerText.includes('MT: Перевод после фона')")
    assert ev("mock.calls.filter(x=>x.type==='translate'&&x.text==='Перевод после фона').length===2")
    # Permission request finishes late, after a successful fresh capture.
    ev("mock.holdMic=true")
    mic.tap();page.wait_for_function("!!mock.late")
    ev("mock.native(false);mock.native(true)");live()
    ev("mock.late()")
    page.wait_for_function("mock.tracks.filter(t=>t.readyState==='live').length===1")
    mic.tap();off()
    assert ev("mock.tracks.every(t=>t.readyState==='ended')")
    assert not errors,errors
    print('PASS: browser UI lifecycle, retained history, fresh capture, stalled translation, repeated cycles, late permission, manually stopped mic')
    browser.close()
