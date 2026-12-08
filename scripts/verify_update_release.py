"""Offline check of a complete signed release directory against a trusted public key.
No network access, private key access, installation or publication.
"""
import argparse
import pathlib
import subprocess

from sign_update_manifest import create_manifest, NAMES, MANIFEST, SIGNATURE

def verify(version, folder, public_key):
    expected_files = NAMES | {MANIFEST, SIGNATURE}
    for entry in folder.iterdir():
        if entry.name not in expected_files or not entry.is_file() or entry.is_symlink():
            raise ValueError("Unexpected release directory entry: " + entry.name)
    manifest, signature = folder / MANIFEST, folder / SIGNATURE
    if not manifest.is_file() or not signature.is_file():
        raise ValueError("Missing publisher manifest or signature")
    if not 0 < manifest.stat().st_size <= 16384 or signature.stat().st_size != 64:
        raise ValueError("Invalid manifest or signature size")
    subprocess.run(["openssl","pkeyutl","-verify","-rawin","-pubin","-inkey",str(public_key),
                    "-in",str(manifest),"-sigfile",str(signature)],check=True)
    if manifest.read_bytes() != create_manifest(version, folder):
        raise ValueError("Installer set, version, size or SHA-256 differs from the signed manifest")
    print("The exact installer set matches the publisher-signed manifest. Nothing installed or published.")

if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", required=True)
    parser.add_argument("--folder", type=pathlib.Path, required=True)
    parser.add_argument("--public-key", type=pathlib.Path,
                        default=pathlib.Path(__file__).resolve().parents[1]/"reader/update-public-key.pem")
    args=parser.parse_args()
    verify(args.version,args.folder,args.public_key)
