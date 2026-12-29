import {mkdir,copyFile} from 'node:fs/promises';
await mkdir('public/vendor/ort',{recursive:true});
for(const name of ['ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm','ort-wasm-simd-threaded.jsep.mjs','ort-wasm-simd-threaded.jsep.wasm'])await copyFile('node_modules/onnxruntime-web/dist/'+name,'public/vendor/ort/'+name);
import {execFileSync} from 'node:child_process';
execFileSync('python3',['scripts/vendor-sherpa.py'],{stdio:'inherit'});
execFileSync('node',['--expose-gc','scripts/vendor-lexicon.mjs'],{stdio:'inherit'});
