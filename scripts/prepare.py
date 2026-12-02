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
    for voice in ('af_heart','am_michael','bf_emma','bm_george','af_bella','am_puck'):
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

# Include notices from the exact web runtime dependency referenced by Transformers.js.
ort_version='1.22.0-dev.20250409-89f8206ba4'
with archive(f'https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-{ort_version}.tgz') as src:
    notices=[member for member in src.getmembers() if member.isfile() and
             member.name.lower().split('/')[-1] in ('license','license.txt','thirdpartynotices.txt')]
    if not notices:
        raise RuntimeError('The ONNX Runtime package is missing its licence files.')
    dest=ROOT/'legal'
    dest.mkdir(exist_ok=True)
    for member in notices:
        (dest/('onnx-'+member.name.replace('/','-'))).write_bytes(src.extractfile(member).read())
