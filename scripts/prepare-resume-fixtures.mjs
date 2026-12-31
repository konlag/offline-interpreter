// Explicit test setup only. Download pinned public models outside the app tree.
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import {voices} from '../src/voice-catalog.js';
import {translationFiles,modelUrl} from '../src/offline-assets.js';
import {asrBase,asrFiles} from '../src/catalog.js';
const output=process.argv[2];
if(!output)throw Error('Usage: node scripts/prepare-resume-fixtures.mjs /tmp/interpreter-model-fixtures');
const dir=path.resolve(output),run=promisify(execFile),models=JSON.parse(await fs.readFile(new URL('../src/models.json',import.meta.url),'utf8'));
await fs.mkdir(dir,{recursive:true});
const urls=[...asrFiles('ru','es').map(x=>({url:asrBase+x})),...['ru-es','es-ru'].flatMap(k=>translationFiles.map(f=>({url:modelUrl(models[k],f)}))),...['ru','es'].flatMap(k=>voices[k].files)];
const manifest=urls.map((m,i)=>({...m,file:'model-'+i}));
await fs.writeFile(path.join(dir,'manifest.json'),JSON.stringify(manifest));
await fs.writeFile(path.join(dir,'seed.html'),'<html><body>Offline model fixtures</body></html>');
for(let i=0;i<manifest.length;i+=4)await Promise.all(manifest.slice(i,i+4).map(async m=>{
 const file=path.join(dir,m.file);
 await run('curl',['--fail','--location','--silent','--show-error','--retry','2',m.url,'-o',file]);
 if(m.sha&&createHash('sha256').update(await fs.readFile(file)).digest('hex')!==m.sha)throw Error('Voice checksum mismatch: '+m.url);
 console.log(m.file,(await fs.stat(file)).size);
}));
