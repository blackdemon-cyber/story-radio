"""Bundle a pinned PDF export engine for offline document creation."""
import io
import pathlib
import tarfile
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1] / 'reader'
def prepare_pdf_export():
    url = 'https://registry.npmjs.org/pdf-lib/-/pdf-lib-1.17.1.tgz'
    with urllib.request.urlopen(url, timeout=90) as reply:
        payload = reply.read(20 * 1024 * 1024 + 1)
    if len(payload) > 20 * 1024 * 1024:
        raise RuntimeError('PDF library archive exceeds expected size')
    target = ROOT / 'pdf-export'
    target.mkdir(exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(payload), mode='r:gz') as bundle:
        (target / 'pdf-lib.min.js').write_bytes(bundle.extractfile('package/dist/pdf-lib.min.js').read())
        licence = next((member for member in bundle.getmembers() if member.isfile() and member.name in ('package/LICENSE', 'package/LICENSE.md', 'package/LICENSE.txt')), None)
        if licence is None:
            raise RuntimeError('Missing PDF library licence')
        (target / 'LICENSE.txt').write_bytes(bundle.extractfile(licence).read())

if __name__ == '__main__':
    prepare_pdf_export()
