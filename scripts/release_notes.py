"""Use the reader's versioned update notice for the public release."""
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
notes = json.loads((root / "reader/release.json").read_text())
version = (root / "VERSION").read_text().strip()
if notes["version"] != version or not notes["changes"]:
    raise SystemExit(f"Add reader release notes for version {version} before packaging.")
print(f"## What's new in Story Radio {version}\n")
for change in notes["changes"]:
    print(f"- {change}")
print("\nChoose the installer for your device. Android APKs labelled preview use a separate app identity. See BUILD.md for signing and update details.")
