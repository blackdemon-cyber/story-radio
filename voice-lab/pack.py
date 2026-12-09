"""Install an optional model-only voice pack into a new directory."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import tempfile
from urllib.request import urlopen
from shutil import copytree
from datetime import datetime, timezone

HERE = Path(__file__).resolve().parent
LEGAL = HERE.parent / "reader" / "legal" / "voice-packs"
PACKS = json.loads((HERE / "packs.json").read_text(encoding="utf-8"))
TERMS = {
    "piper": ("Piper-AU-credits.txt", "Piper-AU-attribution.txt", "CC-BY-4.0.txt"),
    "supertonic": ("Supertonic-terms.txt", "Open-RAIL-M.txt"),
}


def agreement(pack):
    digest = hashlib.sha256()
    pages = []
    for name in TERMS[pack]:
        content = (LEGAL / name).read_bytes()
        digest.update(name.encode() + b"\0" + hashlib.sha256(content).digest())
        pages.append(content.decode("utf-8"))
    return "\n\n".join(pages), digest.hexdigest()


def download(source, target, expected):
    target.parent.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256()
    with urlopen(source, timeout=180) as response, target.open("xb") as output:
        while chunk := response.read(1024 * 1024):
            digest.update(chunk)
            output.write(chunk)
    if digest.hexdigest() != expected:
        raise ValueError(f"Integrity check failed for {target.name}")


def install(pack, destination, confirm=input, retrieve=download):
    info = PACKS[pack]
    terms, terms_sha = agreement(pack)
    if destination.exists():
        raise FileExistsError(destination)
    print(terms)
    if confirm("\nType AGREE to accept these voice pack terms and download: ").strip() != "AGREE":
        return False
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=destination.parent) as staging:
        root = Path(staging) / "pack"
        root.mkdir()
        for name, expected in info["files"].items():
            url = f"https://huggingface.co/{info['repo']}/resolve/{info['revision']}/{name}"
            retrieve(url, root / name, expected)
        copytree(LEGAL, root / "Story-Radio-notices", ignore=lambda path, names:
                 [name for name in names if name not in TERMS[pack]])
        receipt = {"pack": pack, "revision": info["revision"], "termsSha256": terms_sha,
                   "acceptedUtc": datetime.now(timezone.utc).isoformat()}
        (root / "Story-Radio-receipt.json").write_text(json.dumps(receipt, indent=2), encoding="utf-8")
        if destination.exists():
            raise FileExistsError(destination)
        os.rename(root, destination)
    return True


def verified_install(pack):
    location = os.environ.get("STORY_RADIO_VOICE_PACK")
    if not location:
        raise SystemExit("Install the pack with voice-lab/pack.py and set STORY_RADIO_VOICE_PACK to its directory.")
    root = Path(location)
    receipt = json.loads((root / "Story-Radio-receipt.json").read_text(encoding="utf-8"))
    if (receipt.get("pack"), receipt.get("revision"), receipt.get("termsSha256")) != (
        pack, PACKS[pack]["revision"], agreement(pack)[1]
    ):
        raise ValueError("Pack revision or terms changed. Install the current pack in a new directory.")
    for name, expected in PACKS[pack]["files"].items():
        with (root / name).open("rb") as stream:
            digest = hashlib.sha256()
            for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                digest.update(chunk)
        if digest.hexdigest() != expected:
            raise ValueError(f"Damaged voice pack file: {name}")
    return root


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pack", choices=PACKS)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    print("Installed." if install(args.pack, args.destination) else "Cancelled.")
