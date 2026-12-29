// Sherpa-ready Piper model weights and token lists, pinned to upstream revisions.
// Downloaded only on explicit user action. No text or audio leaves the device.
const voice=(name,revision,phonemeVoice,size,modelHash,tokensHash)=>({
 name,phonemeVoice,size,card:'https://huggingface.co/csukuangfj/vits-piper-'+name+'/blob/'+revision+'/MODEL_CARD',
 files:[{url:'https://huggingface.co/csukuangfj/vits-piper-'+name+'/resolve/'+revision+'/'+name+'.onnx',sha:modelHash},
 {url:'https://huggingface.co/csukuangfj/vits-piper-'+name+'/resolve/'+revision+'/tokens.txt',sha:tokensHash}]
});
export const voices={
 ru:voice('ru_RU-dmitri-medium','51cc3e9ea521e33ef3771f11e02b29ecb42a91f1','ru',63201422,'9d6319458fe67d443586aa2c2fe99b6f0d8b92ac9496168204442ef93d6b64e6','2619c1a9de1bcf928162f40c583caf39368cfd6b2340c7bcad51dc634411ec36'),
 es:voice('es_AR-daniela-high','b95fc6d7ff65e5da79796531cb4e760931b89888','es-419',113851893,'a9606e518795605fedc1d424154ddde1550eeee9df97786cb3efba3dabe971e7','ef3a7e4a8d1af0c9d4dc45aaae1a6242ebe24a7ed6f3d025a49eb29682784c6d'),
 en:voice('en_US-ljspeech-medium','34f390d13b9edbaa30c339127de0f9c4c5948c90','en',63531507,'8ceba58a4b540d4e7e7e24ad079cf0d92762a4fd334e059f12940787c6c37b3d','ef3a7e4a8d1af0c9d4dc45aaae1a6242ebe24a7ed6f3d025a49eb29682784c6d')
};
