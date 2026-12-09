"""Build the standalone Python pack installer with its offline notices."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from pack import HERE, LEGAL, TERMS

if __name__ == "__main__":
    project = HERE.parent
    files = [HERE / name for name in ("pack.py", "packs.json", "INSTALL.md")]
    files.extend(LEGAL / name for name in sorted(set(TERMS["piper"] + TERMS["supertonic"])))
    with ZipFile("Story-Radio-voice-pack-installer.zip", "x", compression=ZIP_DEFLATED) as archive:
        for path in files:
            archive.write(path, path.relative_to(project))
