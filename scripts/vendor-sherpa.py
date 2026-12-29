#!/usr/bin/env python3
"""Prepare pinned upstream Sherpa TTS runtime, without any voice-model weights."""
import hashlib
import os
from pathlib import Path
import re
import shutil
import subprocess
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public/vendor/sherpa/runtime"
NAME = "sherpa-onnx-wasm-simd-2.0.4-vits-piper-en_US-libritts_r-medium"
URL = f"https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.4/{NAME}.tar.bz2"
SHA256 = "6962b5b6291b0d4a687ddd2ade4cfc4e9516fad30ff12173dc116c8ba39ca100"
FILES = ["sherpa-onnx-wasm-main-tts.js", "sherpa-onnx-wasm-main-tts.wasm", "sherpa-onnx-tts.js",
         "piper-phonemize/piper-phonemize-wasm-main.js", "piper-phonemize/piper-phonemize-wasm-main.wasm",
         "piper-phonemize/piper-phonemize-wasm-main.data", "piper-phonemize/piper-phonemize.js"]
def sha(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()

with tempfile.TemporaryDirectory() as directory:
    archive = Path(os.environ.get("SHERPA_TTS_ARCHIVE", ROOT / ".cache/sherpa" / (NAME + ".tar.bz2")))
    if not archive.is_file():
        archive.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["curl", "--fail", "--location", "--silent", "--show-error", "--retry", "3", URL, "-o", str(archive)], check=True)
    if sha(archive) != SHA256:
        raise SystemExit("Sherpa runtime archive checksum mismatch")
    tmp = Path(directory) / "runtime"
    with tarfile.open(archive, "r:bz2") as t:
        for filename in FILES:
            member = t.getmember(f"./{NAME}/{filename}")
            if not member.isfile():
                raise SystemExit("Unexpected Sherpa archive member")
            dest = tmp / filename
            dest.parent.mkdir(parents=True, exist_ok=True)
            with t.extractfile(member) as src, dest.open("wb") as dst:
                shutil.copyfileobj(src, dst)
    # The upstream demo preloads an English example voice via a 75MB .data
    # package. Remove exactly that generated loader; model files are provided
    # explicitly by our Worker from user-selected offline packs instead.
    js = tmp / FILES[0]
    source = js.read_text()
    start = source.index('if(!Module["expectedDataFileDownloads"])')
    end = re.search(r'loadPackage\(\{files:\[.*?\],remote_package_size:\d+\}\)\}\)\(\)', source[start:])
    if not end:
        raise SystemExit("Unexpected Emscripten preload format")
    js.write_text(source[:start] + source[start + end.end():])
    OUT.mkdir(parents=True, exist_ok=True)
    for filename in FILES:
        dest = OUT / filename
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(tmp / filename, dest)
print("Sherpa-onnx 2.0.4 + Piper phonemizer ready (no embedded voice models)")
