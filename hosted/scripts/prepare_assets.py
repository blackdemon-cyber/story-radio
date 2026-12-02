"""Restore Story Radio's pinned narration assets for a source-only checkout."""
import hashlib
import io
import json
from pathlib import Path
import tarfile
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1] / "dist"
NEURAL = ROOT / "neural"
MODEL = NEURAL / "model"
LEGACY = ROOT / "narration"
HF = "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/"
MANIFEST = json.loads((Path(__file__).with_name("assets.json")).read_text())


def write(path, data):
    expected = MANIFEST[str(path.relative_to(ROOT))]
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError(f"Checksum mismatch for {path.name}")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def extract(url, files):
    with urlopen(url, timeout=180) as response:
        archive = tarfile.open(fileobj=io.BytesIO(response.read()), mode="r:gz")
    with archive:
        for member, dest in files.items():
            data = archive.extractfile("package/" + member).read()
            if dest.name == "kokoro.mjs":
                data = data.replace(b'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/voices/${e}.bin', b'${new URL(e+".bin",import.meta.url).href}')
                data = data.replace(b'export{Ef as KokoroTTS', b'export{Wg as modelEnvironment,Ef as KokoroTTS')
            write(dest, data)


kokoro_files = {"dist/kokoro.web.js": NEURAL / "kokoro.mjs"}
for voice in ("af_heart", "af_bella", "bf_emma", "am_michael", "am_puck", "bm_george"):
    kokoro_files[f"voices/{voice}.bin"] = NEURAL / f"{voice}.bin"
extract("https://registry.npmjs.org/kokoro-js/-/kokoro-js-1.2.1.tgz", kokoro_files)
runtime = ["ort-wasm-simd-threaded.jsep." + ext for ext in ("mjs", "wasm")]
extract("https://registry.npmjs.org/@huggingface/transformers/-/transformers-3.5.1.tgz",
        {"dist/" + name: NEURAL / name for name in runtime})
extract("https://registry.npmjs.org/mespeak/-/mespeak-2.0.2.tgz", {
    "src/" + name: LEGACY / name for name in ("ESpeak.js", "index.js", "mespeak_config.json")
} | {"voices/en/en-us.json": LEGACY / "en-us.json"})
with urlopen(HF + "onnx/model_quantized.onnx?download=true", timeout=180) as response:
    for index in range(12):
        write(MODEL / "onnx" / f"part-{index:02d}", response.read(8 * 1024 * 1024))
    if response.read(1):
        raise ValueError("Unexpected model length")
print("Narration assets are ready.")
