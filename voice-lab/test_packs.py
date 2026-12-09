"""Exercise real pack downloads, offline notices, cancellation and failed installs."""
import contextlib
import io
import json
from pathlib import Path
import tempfile
from pack import HERE, PACKS, TERMS, LEGAL, agreement, install
import hashlib

with tempfile.TemporaryDirectory() as temp:
    for pack, info in PACKS.items():
        dest = Path(temp) / pack
        def refuse_network(*_):
            raise AssertionError("download before consent")
        with contextlib.redirect_stdout(io.StringIO()):
            assert not install(pack, dest, lambda _: "", refuse_network)
            assert not dest.exists()
            def interrupted(url, path, digest):
                raise OSError("interrupted")
            try:
                install(pack, dest, lambda _: "AGREE", interrupted)
            except OSError:
                pass
            assert not dest.exists()
            assert install(pack, dest, lambda _: "AGREE")
        receipt = json.loads((dest / "Story-Radio-receipt.json").read_text())
        assert receipt["termsSha256"] == agreement(pack)[1]
        for name in TERMS[pack]:
            assert (dest / "Story-Radio-notices" / name).read_bytes() == (LEGAL / name).read_bytes()
        notice = "ATTRIBUTION.md" if pack == "piper" else "LICENSE"
        bundled = "Piper-AU-attribution.txt" if pack == "piper" else "Open-RAIL-M.txt"
        assert (dest / notice).read_bytes() == (LEGAL / bundled).read_bytes()
        assert set(info["files"]) <= {str(p.relative_to(dest)) for p in dest.rglob("*")}
        print("Verified",pack,len(info["files"]),"upstream files and",len(TERMS[pack]),"offline notices")
