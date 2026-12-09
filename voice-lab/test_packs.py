"""Exercise real pack downloads, offline notices, cancellation and failed installs."""
import contextlib
import io
import json
from pathlib import Path
import tempfile
import os
from pack import HERE, PACKS, TERMS, LEGAL, agreement, install, verified_install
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
        os.environ["STORY_RADIO_VOICE_PACK"] = str(dest)
        assert verified_install(pack) == dest
        receipt_path = dest / "Story-Radio-receipt.json"
        receipt_path.write_text(json.dumps({**receipt, "termsSha256": "outdated"}))
        try:
            verified_install(pack)
        except ValueError:
            pass
        else:
            raise AssertionError("outdated terms accepted")
        receipt_path.write_text(json.dumps(receipt))
        (dest / "README.md").write_bytes(b"changed")
        try:
            verified_install(pack)
        except ValueError:
            pass
        else:
            raise AssertionError("modified file accepted")
