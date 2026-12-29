# Offline TTS runtime: license and corresponding sources

The application uses the upstream **sherpa-onnx 2.0.4** WebAssembly SIMD build, Apache-2.0, and a separately hosted worker containing **piper-phonemize 1.6.1** and **eSpeak NG**, licensed under GPL version 3. See the accompanying licenses directory; the uni-algo dependency's license is also included.

- Corresponding Sherpa source: https://github.com/k2-fsa/sherpa-onnx/tree/v2.0.4
  (WASM build script: https://github.com/k2-fsa/sherpa-onnx/blob/v2.0.4/build-wasm-simd-tts.sh ; TTS wrapper and configuration: https://github.com/k2-fsa/sherpa-onnx/tree/v2.0.4/wasm/tts).
- Corresponding Piper phonemizer source, exact revision 5f92f0be450da6d26bf0321f814411b1369f1e49: https://github.com/csukuangfj/piper-phonemize/tree/5f92f0be450da6d26bf0321f814411b1369f1e49 (including build-wasm-simd-browser.sh).
- The phonemizer build fetches eSpeak NG from https://github.com/csukuangfj/espeak-ng/archive/ed530aa113046142eb5115cf2fc9157854d0ffe1.zip (SHA256 e4e262cbe34f7fe21f91f1ba3397f2728e1f30eafbae7853f2b753a9ed13f0dd). This is the full corresponding source revision used for the linked eSpeak library and compiled voice dictionaries. Other pinned dependencies are enumerated in the phonemizer's CMakeLists.txt.
- Upstream binary archive (for verification): https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.4/sherpa-onnx-wasm-simd-2.0.4-vits-piper-en_US-libritts_r-medium.tar.bz2
  (SHA256 6962b5b6291b0d4a687ddd2ade4cfc4e9516fad30ff12173dc116c8ba39ca100).

Our preparation script `scripts/vendor-sherpa.py` removes the generated demo preload loader, does not distribute the demo model, and copies the remaining runtime files. No other Sherpa or phonemizer binary changes are made. All the app's integration code and the build preparation script are in https://github.com/konlag/offline-interpreter, GPL-3.0-only.

The above source repositories and the application's repository make source code available without charge.

## Optional voice packs

Voice model weights are NOT embedded in or redistributed with the APK. On explicit user action the application downloads the exact upstream model + tokens pinned in `src/voice-catalog.js`. Model cards (including data and training information):
- Dmitri (Russian; dataset CC0): https://huggingface.co/csukuangfj/vits-piper-ru_RU-dmitri-medium/blob/51cc3e9ea521e33ef3771f11e02b29ecb42a91f1/MODEL_CARD
- Daniela (Argentine Spanish; OpenSLR 61 dataset CC BY-SA 4.0): https://huggingface.co/csukuangfj/vits-piper-es_AR-daniela-high/blob/b95fc6d7ff65e5da79796531cb4e760931b89888/MODEL_CARD
- LJSpeech (English; public-domain dataset): https://huggingface.co/csukuangfj/vits-piper-en_US-ljspeech-medium/blob/34f390d13b9edbaa30c339127de0f9c4c5948c90/MODEL_CARD
Dataset licenses are not automatically a blanket license for trained weights; consult the individual model cards before independent redistribution or use outside this application.
