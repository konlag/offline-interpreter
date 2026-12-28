# Third-party notices
The Offline Interpreter application source is licensed under GPL-3.0-only. The included upstream components retain their respective copyrights and licenses.

## TinyASR / TinyLID
Copyright and license information: [upstream TinyASR](https://github.com/dkaraush/tinyasr), exact revision [8bdecc4d2bdd3eb53f3c7961372f8b102ea86dd0](https://github.com/dkaraush/tinyasr/tree/8bdecc4d2bdd3eb53f3c7961372f8b102ea86dd0). GPL-3.0-or-later and upstream additional permission, reproduced in [LICENSE](third_party/tinyasr/LICENSE) and [LICENSE-EXCEPTION.md](third_party/tinyasr/LICENSE-EXCEPTION.md). Corresponding Rust sources, C headers and WASM build scripts are included in `third_party/tinyasr`. The unmodified single-thread WASM is also provided in `public/vendor`. The TinyASR/TinyLID speech models and Silero VAD are downloaded from the pinned upstream revision on explicit user request, not embedded in the APK.

## Translation engine
- [Transformers.js v3.8.1](https://github.com/huggingface/transformers.js/tree/3.8.1), Apache-2.0 ([license](LICENSES/Transformers.js-Apache-2.0.txt)).
- [ONNX Runtime](https://github.com/microsoft/onnxruntime/tree/89f8206ba4), MIT ([license](LICENSES/ONNX-Runtime-MIT.txt), [ThirdPartyNotices](LICENSES/ONNX-Runtime-ThirdPartyNotices.txt)), installed from the exact package version in package-lock.json.
- OPUS-MT models distributed by [Helsinki-NLP](https://huggingface.co/Helsinki-NLP) and ONNX conversions by [Xenova](https://huggingface.co/Xenova). The six pinned repositories and revisions are listed in [src/models.json](src/models.json). The original model cards list Apache-2.0 for RU↔ES, ES↔EN and EN→RU; RU→EN lists Apache-2.0 and CC-BY-4.0. The individual converted model cards may not separately specify a license. Consult the model cards for attribution and model-specific terms. These model weights are not redistributed in the APK or repository.

## Native shell and other dependencies
- [Capacitor](https://github.com/ionic-team/capacitor) 8.7.2, MIT ([license](LICENSES/Capacitor-MIT.txt)).
- [AndroidX](https://android.googlesource.com/platform/frameworks/support), Apache-2.0; [Apache Cordova Android](https://github.com/apache/cordova-android), Apache-2.0. Exact native dependency versions are in `android/variables.gradle` and Gradle files.
- Vite and other JavaScript dependencies: versions and licenses in `package-lock.json`. Sources are available from the package repositories. Build dependencies are obtained with `npm ci`.

The Android APK is a debug preview, not a production-signed release. It contains JavaScript, native shell code and local inference runtimes; model files are installed separately. Build instructions and corresponding sources are in the repository.
