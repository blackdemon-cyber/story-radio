"""Download the public neural runtime and voices into the packaged reader."""
import io
import pathlib
import shutil
import tarfile
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1] / 'reader'
def archive(url):
    with urllib.request.urlopen(url, timeout=180) as reply:
        return tarfile.open(fileobj=io.BytesIO(reply.read()), mode='r:gz')

with archive('https://registry.npmjs.org/kokoro-js/-/kokoro-js-1.2.1.tgz') as src:
    code = src.extractfile('package/dist/kokoro.web.js').read()
    original = b'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/voices/${e}.bin'
    assert original in code and b'export{Ef as KokoroTTS' in code
    code = code.replace(original, b'${new URL(e+".bin",import.meta.url).href}')
    (ROOT/'kokoro.js').write_bytes(code.replace(b'export{Ef as KokoroTTS', b'export{Wg as modelEnvironment,Ef as KokoroTTS'))
    for voice in ["af_heart","af_alloy","af_aoede","af_bella","af_jessica","af_kore","af_nicole","af_nova","af_river","af_sarah","af_sky","am_adam","am_echo","am_eric","am_fenrir","am_liam","am_michael","am_onyx","am_puck","am_santa","bf_alice","bf_emma","bf_isabella","bf_lily","bm_daniel","bm_fable","bm_george","bm_lewis"]:
        (ROOT/(voice+'.bin')).write_bytes(src.extractfile('package/voices/'+voice+'.bin').read())
    (ROOT/'Kokoro-LICENSE.txt').write_bytes(src.extractfile('package/LICENSE').read())
with archive('https://registry.npmjs.org/@huggingface/transformers/-/transformers-3.5.1.tgz') as src:
    for ext in ('mjs','wasm'):
        name='ort-wasm-simd-threaded.jsep.'+ext
        (ROOT/name).write_bytes(src.extractfile('package/dist/'+name).read())
    (ROOT/'Transformers-LICENSE.txt').write_bytes(src.extractfile('package/LICENSE').read())
for name in ('config.json','tokenizer.json','tokenizer_config.json','onnx/model_quantized.onnx'):
    dest=ROOT/'model'/name
    dest.parent.mkdir(parents=True,exist_ok=True)
    url='https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/'+name+'?download=true'
    with urllib.request.urlopen(url,timeout=300) as reply, dest.open('wb') as out:
        shutil.copyfileobj(reply,out)
assert (ROOT/'model/onnx/model_quantized.onnx').stat().st_size==92361116

# Reviewed build baseline from CI run 48198905270. Reject upstream drift.
import hashlib, json
manifest = json.loads((ROOT.parent/'scripts/kokoro-sha256.json').read_text())
for path, expected in manifest.items():
    with (ROOT/path).open('rb') as stream:
        digest = hashlib.sha256()
        for chunk in iter(lambda: stream.read(1024*1024), b''):
            digest.update(chunk)
    if digest.hexdigest() != expected:
        raise ValueError('Kokoro asset integrity mismatch: '+path)
print('Verified Kokoro files:', len(manifest))

# Microsoft publishes runtime licence and third-party notices with its 1.22 distribution.
import zipfile
notices_url='https://api.nuget.org/v3-flatcontainer/microsoft.ml.onnxruntime.managed/1.22.0/microsoft.ml.onnxruntime.managed.1.22.0.nupkg'
with urllib.request.urlopen(notices_url,timeout=90) as reply:
    with zipfile.ZipFile(io.BytesIO(reply.read())) as notices:
        legal=ROOT/'legal'
        legal.mkdir(exist_ok=True)
        for filename in ('LICENSE.txt','ThirdPartyNotices.txt'):
            (legal/('ONNX-'+filename)).write_bytes(notices.read(filename))

# PDF text extraction is bundled locally; users' documents are never sent to npm.
# Pin the upstream package and copy only the known modules and data directories.
with archive('https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-5.4.624.tgz') as pdf:
    target=ROOT/'pdfjs'
    target.mkdir(exist_ok=True)
    for name in ('pdf.mjs','pdf.worker.mjs'):
        (target/name).write_bytes(pdf.extractfile('package/legacy/build/'+name).read())
    (target/'LICENSE').write_bytes(pdf.extractfile('package/LICENSE').read())
    for member in pdf.getmembers():
        parts=pathlib.PurePosixPath(member.name).parts
        if member.isfile() and len(parts)==3 and parts[0]=='package' and parts[1] in ('cmaps','standard_fonts','wasm'):
            folder=target/parts[1]
            folder.mkdir(exist_ok=True)
            (folder/parts[2]).write_bytes(pdf.extractfile(member).read())

# Bundle the pinned local PDF exporter, with its licence.
from prepare_document_export import prepare_pdf_export
prepare_pdf_export()

# Bundle the pinned local Supabase browser SDK.
from prepare_supabase import prepare_supabase
prepare_supabase()
