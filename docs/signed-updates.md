# Publisher-authenticated Story Radio updates (P-02)

Status: security development branch only. Desktop verifier implemented and tested with disposable keys. Owner-provided Ed25519 public key pinned on the security branch; fingerprint independently recomputed and matched. Owner-local signing rehearsal and native verification pending. No release published. Android retains existing package ID, version-code and APK signing certificate verification. Native Authenticode, Developer ID, notarisation and physical-device tests remain separate requirements (B-14/P-20). This signature does not replace OS trust warnings, authenticate an initial installation, or protect an already-compromised user device.

## Why this is different

GitHub's SHA-256 metadata and installer are hosted together. A compromised publishing account can replace both. The new desktop client instead requires a detached Ed25519 signature from an independently held publisher key. Only the public verification key is bundled; GitHub, its Actions and the app must never receive the private key. Keep repository two-factor authentication and branch/release protection enabled.

## First-time owner setup (free, no subscription)

On your own trusted computer with OpenSSL 3 and Python 3.11 or later, create a separate offline folder outside the repository. On Unix/Git Bash, for example:

```sh
mkdir -p "$HOME/story-radio-publisher"
chmod 700 "$HOME/story-radio-publisher"
openssl genpkey -algorithm ED25519 -aes-256-cbc -out "$HOME/story-radio-publisher/update-private.pem"
openssl pkey -in "$HOME/story-radio-publisher/update-private.pem" -pubout -out "$HOME/story-radio-publisher/update-public.pem"
openssl pkey -pubin -in "$HOME/story-radio-publisher/update-public.pem" -outform DER | openssl dgst -sha256
```

Protect the passphrase and keep two encrypted backups outside GitHub. On Windows also ensure the folder is accessible only to the publisher's user account. Do not reuse the Android signing keystore, a Supabase key, GitHub token or OS signing certificate. Do not share the private key or passphrase with ChatGPT, GitHub Actions, email or the repo. Supply only update-public.pem (and its independently confirmed fingerprint) for a reviewed commit at reader/update-public-key.pem. Without that public key, desktop clients fail closed on newer updates. Never ship a fixture key. The initial trusted-key build needs a separately authenticated distribution path and owner-reviewed public fingerprint; older installed releases still use their previous checks until upgraded. Rotate compromised keys via a separately verified trusted build, not by fetching a replacement key from the release.

## Pinned publisher identity

Owner generated the encrypted private key locally on 8 December 2026 and supplied only the public PEM and SPKI SHA-256 fingerprint. The public key is committed at [reader/update-public-key.pem](../reader/update-public-key.pem), commit 0e0967c. Expected DER SPKI SHA-256:

```
aacf11230bbab6e2de5d350a472ce69885d57af89e5cc2addc9a36d0a47f3445
```

CI verifies Ed25519 key type and this fingerprint using Node and OpenSSL. This detects accidental replacement, but does not protect against a malicious simultaneous change to both the trusted key and its expected fingerprint; protect source and initial distribution independently. Owner should test signing a clearly labelled non-release challenge, confirm Windows filesystem ACLs and retain encrypted offline backups before release signing. Never overwrite the owner key with test fixtures.

## Manifest and release candidates

Format: exact ASCII bytes, LF line endings, final LF, no extra fields. First row is story-radio-update-v1, repository slug, three-part version, separated by tabs. Each subsequent row is allowed asset filename, positive decimal byte count (max 2 GiB), lowercase SHA-256 (64 hex), separated by tabs. One entry per name. The signature file is exactly 64 raw Ed25519 bytes. Manifest maximum 16 KiB. Desktop checks exact v<version> tag and strictly newer installed version; only named platform assets are used. The signature binds all bytes including repository, version, filename, size and hash. Redirects restricted to approved GitHub HTTPS hosts. The verified file is rehashed just before launch; local same-user malware remains outside this trust model.

Candidate packaging should run on an approved commit with passing checks. Download all original final installer artifacts into a fresh folder. Inspect build provenance and platform signatures before signing. Sign only the final bytes after any OS signing or notarisation. The security branch's proposed package workflow generates candidates only; the older automatic Android-attachment and historical v1 publication workflows are retired here. No automatic release publishing. Core coordinates integration and owner approval.

```sh
python scripts/sign_update_manifest.py --version X.Y.Z --folder /path/to/reviewed-installers --private-key "$HOME/story-radio-publisher/update-private.pem"
```

The script requires all six desktop installer files, can include production/preview Android APKs if present, and verifies the resulting signature against the pinned public key. It makes no network calls and publishes nothing. It refuses existing manifest outputs or private keys inside the repository/release folder. It is an offline signing utility, not a substitute for provenance review.

Before any public release, run the offline verifier against the complete release directory and pinned public key, verify the exact source commit/tag and confirm final approval:

```sh
python scripts/verify_update_release.py --version X.Y.Z --folder /path/to/reviewed-installers
```

The verifier rejects modified, missing and unlisted installer files, a wrong version and an invalid signature. Use the same verification after downloading all draft assets into a fresh directory. For independent verification of an initial installation, obtain the public key and fingerprint through a separately trusted channel, not solely from the release being verified. Upload manifest (story-radio-update-v1.txt), detached signature (story-radio-update-v1.sig) and exactly the listed installers together as a draft GitHub release for vX.Y.Z. Verify the uploaded draft assets against the signed originals before publishing. Never overwrite or append assets to a signed release; create a new approved version. This process is not yet rehearsed end-to-end. For Android the manifest is available for independent checking, but the app's runtime update verifier currently uses its existing APK signer check, not this manifest.

## Remaining gates

- Publisher public key provisioned on security branch; owner-local signing rehearsal, Windows ACL and encrypted backup confirmation remain pending. No release signature or private key created by the assistant.
- Full native Windows/macOS/Linux packaging and actual update download/launch tests, interruption and wrong-host tests at the platform level; Android emulator regression checks after shared updater edits.
- Release workflow rehearsal with approved artifacts and owner sign-off; existing main/released versions remain unchanged.
- P-03 build dependency provenance and P-01 licensing; platform signing/notarisation, secure key rotation, local compromise/rollback limitations. The current check prevents downgrade relative to installed version, not freeze attacks or a first-install trust problem.
