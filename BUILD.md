# Story Radio launchers

The desktop app opens the bundled reader inside a dedicated window using WebView2 on Windows and bundled Electron on Mac and Linux. Its Story Radio menu includes **Check for updates**. Android runs the reader in its own WebView. Books stay on the device. Desktop browsers, Android installs and the hosted Story Radio site have separate bookshelves. The original single-file reader is preserved at the repository root.

The reader includes a book and chapter editor, covers, six Kokoro voices and continuous chapter audio. Locally generated chapter audio plays in a native audio control. Long chapters take time to prepare before playback. The source checkout downloads the voice assets during the build.

## Local builds
Run `python scripts/prepare.py` from the repository root first. To use just the reader, run `python -m http.server 8000 --directory reader` and open localhost:8000. Desktop packaging uses JDK 21, Python 3 and the native jpackage installer tools. Run `python scripts/desktop.py` on the target OS. Linux packages target Debian/Ubuntu x64. macOS has separate Intel and Apple Silicon disk images. Windows targets x64.

For Android, use JDK 17, Gradle 8.9 and Android SDK 35. In `launcher/android`, run `gradle assembleDebug` for a preview APK. Preview installs use a separate application ID. CI preview signing keys are ephemeral, so keep important books in the production edition.

## Updates and releases
The installed launcher checks stable GitHub Releases for this repository. It offers a matching newer installer and downloads it only after confirmation. In the security development branch, desktop updates require a publisher-signed Ed25519 manifest that binds the repository, exact release version, asset name, size and SHA-256. Missing trust key, invalid signature or mismatched bytes prevents installation. Android retains its package identity, increasing version code and existing signer checks. The system installer handles installation. A public release needs a three-part version, e.g. v1.0.1, and the asset filenames in the build scripts.

Change the root VERSION file to a higher three-part version to build release candidates. The security branch's proposed workflow stops at CI artifacts; publication requires the owner to review and sign the manifest offline. See [signed update setup](docs/signed-updates.md). The Android version code, desktop metadata and update checker use that same version. The launchers built without macOS notarisation or Windows Authenticode are unsigned by a publisher certificate. Windows or macOS may prompt about the publisher.

For upgradable Android releases configure repository Actions secrets `ANDROID_KEYSTORE_B64`, `ANDROID_STORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` using one backed-up private release keystore. Never commit the keystore or passwords. Without these secrets, the release-candidate workflow does not produce a production Android APK. The 1.10.0 preview used a temporary key. Keep it installed during migration to the separately identified production edition. A preview cannot update into the production app while preserving its private app data.

Voice engine: kokoro-js 1.2.1, Transformers.js 3.5.1 and onnx-community/Kokoro-82M-v1.0-ONNX. Their licences accompany the bundled runtime. The standalone edition uses the public model and performs synthesis on the user's device.

## Publisher credentials and redistribution

Windows uses WebView2 Evergreen. Install the Microsoft runtime if absent.
Mac and Linux installers bundle Chromium and require Node 24 and npm at build time.
The desktop application's Story Radio menu provides updates and access to
the previous browser bookshelf. In the old browser use Move my bookshelf
to export a file, then import the file in the desktop application. Keep the
original browser data. Audio recordings can be generated again.

For public Windows EXE signing, the publisher must obtain a trusted signing
identity. For macOS Developer ID distribution, an authorised Apple account
must sign and submit the build for notarisation. For Android production
updates, configure the existing four signing secrets with a publisher-owned
release key and complete applicable developer verification. Do not paste keys
into source control or issue reports. A direct Debian package can be built
without a store account. Signing an APT repository is a separate distribution
step. None of these packages implies store approval.

- Windows: https://learn.microsoft.com/windows/apps/package-and-deploy/code-signing-options
- macOS: https://developer.apple.com/developer-id/
- Android: https://developer.android.com/studio/publish/app-signing
- Android identity: https://developer.android.com/developer-verification
- Debian: https://wiki.debian.org/DebianRepository/UseThirdParty

See reader/THIRD-PARTY.txt for the dependency inventory. The publisher
should confirm the transitive notice and corresponding-source obligations
for the exact bundled voice engine, including its eSpeak-derived component.
The [Story Radio Noncommercial Licence](LICENSE) covers the original application code.

On a publisher-controlled Windows build machine, make the certificate available
in the signing user's certificate store and set `RADIO_WINDOWS_CERT_SHA1` to
its thumbprint. Set `RADIO_SIGNTOOL` if signtool.exe is outside PATH. This
signs and verifies the completed EXE installer.
Mac release machines use electron-builder’s Developer ID and notarisation settings.

## Set up the Android publisher key

On the publisher’s own computer, create the permanent keystore outside the project. The Android Studio **Generate Signed Bundle / APK** wizard can create it. Save a second encrypted copy and store the passwords in a password manager. Keep the same key and application ID for future releases.

In the GitHub repository, open **Settings → Secrets and variables → Actions**. Set the four repository secrets listed above. For the keystore value, encode the file as Base64 on your own computer. With GitHub CLI and OpenSSL, you can send the encoded file directly without displaying it:

```sh
openssl base64 -A -in /path/to/story-radio.jks | gh secret set ANDROID_KEYSTORE_B64 --repo blackdemon-cyber/story-radio
```

Once all four secrets are set, use **Actions → Package Story Radio → Run workflow** on an approved main commit to produce candidate artifacts. Never replace or append assets to an already signed release; prepare a new version and sign the complete reviewed asset set.
