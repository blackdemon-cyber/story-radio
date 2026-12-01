# Story Radio launchers

The desktop launcher opens the bundled reader in the default browser at a fixed loopback address and keeps a separate **Check for updates** button. Android runs the reader in its own WebView. Books stay on the device. Desktop browsers, Android installs and the hosted Story Radio site have separate bookshelves. The original single-file reader is preserved at the repository root.

The reader includes a book and chapter editor, covers, six Kokoro voices and continuous chapter audio. Locally generated chapter audio plays in a native audio control. Long chapters take time to prepare before playback. The source checkout downloads the voice assets during the build.

## Local builds
Run `python scripts/prepare.py` from the repository root first. To use just the reader, run `python -m http.server 8000 --directory reader` and open localhost:8000. Desktop packaging uses JDK 21, Python 3 and the native jpackage installer tools. Run `python scripts/desktop.py` on the target OS. Linux packages target Debian/Ubuntu x64. macOS has separate Intel and Apple Silicon disk images. Windows targets x64.

For Android, use JDK 17, Gradle 8.9 and Android SDK 35. In `launcher/android`, run `gradle assembleDebug` for a preview APK. Preview installs use a separate application ID. CI preview signing keys are ephemeral, so keep important books in the production edition.

## Updates and releases
The installed launcher checks stable GitHub Releases for this repository. It offers a matching newer installer and downloads it only after confirmation. Size and GitHub's SHA-256 release asset digest must match before the launcher offers to open the installer. The system installer handles installation. A public release needs a three-part version, e.g. v1.0.1, and the asset filenames in the build scripts.

Change the root VERSION file to a higher three-part version to build and publish a new release. The Android version code, desktop metadata and update checker use that same version. The launchers built without macOS notarisation or Windows Authenticode are unsigned by a publisher certificate. Windows or macOS may prompt about the publisher.

For upgradable Android releases configure repository Actions secrets `ANDROID_KEYSTORE_B64`, `ANDROID_STORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` using one backed-up private release keystore. Never commit the keystore or passwords. CI builds a separately labelled preview APK when those secrets are absent. A preview cannot update into the production app while preserving its private app data.

Voice engine: kokoro-js 1.2.1, Transformers.js 3.5.1 and onnx-community/Kokoro-82M-v1.0-ONNX. Their licences accompany the bundled runtime. The standalone edition uses the public model and performs synthesis on the user's device.
