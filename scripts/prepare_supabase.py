"""Bundle a pinned Supabase browser SDK. No runtime CDN or private key."""
import io
import pathlib
import tarfile
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1] / "reader"
VERSION = "2.120.0"

def prepare_supabase():
    url = f"https://registry.npmjs.org/@supabase/supabase-js/-/supabase-js-{VERSION}.tgz"
    with urllib.request.urlopen(url, timeout=90) as reply:
        data = reply.read(20 * 1024 * 1024 + 1)
    if len(data) > 20 * 1024 * 1024:
        raise RuntimeError("Supabase SDK archive exceeds expected size")
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as bundle:
        code = bundle.extractfile("package/dist/umd/supabase.js").read()
        licence = next((m for m in bundle.getmembers() if m.isfile() and m.name in ("package/LICENSE", "package/LICENSE.md", "package/LICENSE.txt")), None)
        if licence is None:
            raise RuntimeError("Missing Supabase SDK licence")
        notice = bundle.extractfile(licence).read()
        target = ROOT / "supabase-sdk"
        target.mkdir(exist_ok=True)
        (target / "supabase.js").write_bytes(code)
        (target / "LICENSE.txt").write_bytes(notice)

if __name__ == "__main__":
    prepare_supabase()
