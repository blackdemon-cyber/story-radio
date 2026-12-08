"""Create a detached Ed25519 signature OFFLINE using a publisher-owned key.
No key creation, network calls, publication or private key output.
"""
import argparse
import hashlib
import pathlib
import re
import subprocess
import tempfile

REPO = "blackdemon-cyber/story-radio"
NAMES = {
    "Story-Radio-Windows-x64.exe", "Story-Radio-Linux-x64.deb",
    "Story-Radio-macOS-arm64.pkg", "Story-Radio-macOS-x64.pkg",
    "Story-Radio-macOS-arm64.dmg", "Story-Radio-macOS-x64.dmg",
    "Story-Radio-Android.apk", "Story-Radio-Android-preview.apk",
}
REQUIRED = NAMES - {"Story-Radio-Android.apk", "Story-Radio-Android-preview.apk"}
MANIFEST = "story-radio-update-v1.txt"
SIGNATURE = "story-radio-update-v1.sig"

def create_manifest(version, folder):
    if not re.fullmatch(r"(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})", version, flags=re.ASCII):
        raise ValueError("Invalid version")
    present = {p.name for p in folder.iterdir() if p.name in NAMES}
    if not REQUIRED <= present:
        raise ValueError("Missing desktop installer(s): " + ", ".join(sorted(REQUIRED-present)))
    lines = ["story-radio-update-v1\t" + REPO + "\t" + version]
    for name in sorted(present):
        p = folder / name
        if not p.is_file() or p.is_symlink():
            raise ValueError("Expected regular installer file: " + name)
        size = p.stat().st_size
        if not 0 < size <= 2*1024**3:
            raise ValueError("Invalid installer size: " + name)
        with p.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        lines.append(f"{name}\t{size}\t{digest}")
    return ("\n".join(lines)+"\n").encode("ascii")

def sign(version, folder, private_key, public_key):
    if not private_key.is_file() or not public_key.is_file():
        raise ValueError("Both the owner-held private key and pinned public key are required")
    # Never place a private key inside the source checkout or release asset directory.
    root = pathlib.Path(__file__).resolve().parents[1]
    if private_key.resolve().is_relative_to(root) or private_key.resolve().is_relative_to(folder.resolve()):
        raise ValueError("Keep the private key outside the repository and installer folder")
    manifest = create_manifest(version, folder)
    with tempfile.TemporaryDirectory() as temp:
        m, sig = pathlib.Path(temp)/MANIFEST, pathlib.Path(temp)/SIGNATURE
        m.write_bytes(manifest)
        subprocess.run(["openssl","pkeyutl","-sign","-rawin","-inkey",str(private_key),"-in",str(m),"-out",str(sig)],check=True)
        if sig.stat().st_size != 64:
            raise ValueError("Expected an Ed25519 signature")
        subprocess.run(["openssl","pkeyutl","-verify","-rawin","-pubin","-inkey",str(public_key),"-in",str(m),"-sigfile",str(sig)],check=True)
        # No overwrite; review fresh output rather than replacing a signed release.
        if any((folder/n).exists() for n in (MANIFEST,SIGNATURE)):
            raise FileExistsError("Manifest/signature already exists; use a fresh release folder")
        (folder/MANIFEST).write_bytes(manifest)
        (folder/SIGNATURE).write_bytes(sig.read_bytes())
    print("Signed manifest created and verified against the pinned public key. Nothing published.")

if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", required=True)
    parser.add_argument("--folder", type=pathlib.Path, required=True)
    parser.add_argument("--private-key", type=pathlib.Path, required=True)
    parser.add_argument("--public-key", type=pathlib.Path, default=pathlib.Path(__file__).resolve().parents[1]/"reader/update-public-key.pem")
    args=parser.parse_args()
    sign(args.version,args.folder,args.private_key,args.public_key)
