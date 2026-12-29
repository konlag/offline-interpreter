#!/usr/bin/env python3
"""Sign an unsigned APK using the dedicated repository release key.
The key bundle is read from the CI secret, never from the source tree.
"""
import base64
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parent.parent
expected = (root / "android/signing-cert.sha256").read_text().strip().lower()
if not re.fullmatch(r"[0-9a-f]{64}", expected):
    raise SystemExit("Invalid pinned signing certificate")
if len(sys.argv) != 3:
    raise SystemExit("Usage: sign-android.py UNSIGNED_APK OUTPUT_APK")
source, output = map(Path, sys.argv[1:])
if not source.is_file() or output.exists():
    raise SystemExit("Missing unsigned APK or output already exists")
sdk = Path(os.environ["ANDROID_HOME"]) / "build-tools/35.0.0"
bundle = json.loads(os.environ.pop("ANDROID_SIGNING_BUNDLE"))
password = bundle["password"]
# Keep the secret out of command lines and out of the repository/artifacts.
with tempfile.TemporaryDirectory() as temp:
    path = Path(temp) / "signing.p12"
    path.write_bytes(base64.b64decode(bundle["pkcs12"], validate=True))
    path.chmod(0o600)
    env = dict(os.environ, OI_KEY_PASSWORD=password)
    cert = subprocess.check_output([
        "keytool", "-exportcert", "-alias", "offline-interpreter", "-keystore",
        str(path), "-storepass:env", "OI_KEY_PASSWORD",
    ], env=env)
    if hashlib.sha256(cert).hexdigest() != expected:
        raise SystemExit("Refusing to sign: release certificate differs from pinned certificate")
    output.parent.mkdir(parents=True, exist_ok=True)
    aligned = Path(temp) / "aligned.apk"
    subprocess.run([str(sdk / "zipalign"), "-p", "4", str(source), str(aligned)], check=True)
    subprocess.run([
        str(sdk / "apksigner"), "sign", "--ks", str(path), "--ks-type", "PKCS12",
        "--ks-key-alias", "offline-interpreter", "--ks-pass", "env:OI_KEY_PASSWORD",
        "--key-pass", "env:OI_KEY_PASSWORD", "--out", str(output), str(aligned)
    ], env=env, check=True)
verified = subprocess.check_output([str(sdk / "apksigner"), "verify", "--verbose", "--print-certs", str(output)], text=True)
match = re.search(r"Signer #1 certificate SHA-256 digest: ([0-9a-f]+)", verified)
if not match or match.group(1) != expected:
    output.unlink(missing_ok=True)
    raise SystemExit("Generated APK certificate verification failed")
print(verified)
