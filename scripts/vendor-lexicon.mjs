// GPL-3.0-only build script. Runtime does not load nspell or its dictionaries
// into memory. Generate compact expanded membership filters at build time.
import fs from 'node:fs/promises';
import nspell from 'nspell';
import {bloomAdd,normalizeWord} from '../src/lexicon.js';
const dir=new URL('../public/vendor/lexicon/',import.meta.url);
await fs.mkdir(dir,{recursive:true});
for(const lang of ['ru','es','en']){
 const name='dictionary-'+lang;
 const {default:dictionary}=await import(name);
 const start=performance.now();
 let spell=nspell(dictionary);
 const keys=Object.keys(spell.data);
 // 16 bits per expanded form, eight hashes; approximately 0.06% false
 // positives under a uniform distribution. The signal is never conclusive.
 const bytes=new Uint8Array(Math.ceil(keys.length*16/8)+128);
 let included=0;
 for(const word of keys){
  if(!spell.correct(word))continue;
  const norm=normalizeWord(word,lang);
  if(norm&&/[\p{L}]/u.test(norm)){bloomAdd(bytes,norm);included++;}
 }
 if(lang==='es')for(const word of ['sos','podés','tenés','querés','sabés','venís','hablás','comés','vivís','decime','contame','mirá','escuchá','andá','tomá','hacé','acá','che','laburo','bondi'])bloomAdd(bytes,word);
 await fs.writeFile(new URL(lang+'.bin',dir),bytes);
 await fs.copyFile(new URL('../node_modules/'+name+'/license',import.meta.url),new URL(lang+'-LICENSE.txt',dir));
 spell=null;global.gc?.();
 console.log('Lexicon',lang,included,bytes.length,Math.round(performance.now()-start)+'ms');
}
