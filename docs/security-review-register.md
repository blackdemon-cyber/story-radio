# Story Radio — backend, security and privacy workstream

## Scope and branch ownership

Owner instruction: 8 December 2026. This workstream owns authentication, account lifecycle, database and API security, privacy, installers and updates, supply-chain security, licence compliance, and security regression testing. UI/design and core feature implementation belong to separate workstreams.

All work is isolated to `story-radio-security-review`. Do not merge into `main`, publish a release, change live Supabase, or change the UI/core branches as part of this review. Integration is a separate coordinated step; passing branch tests do not establish that another branch contains the fixes. Minimal shared reader changes are permitted for a specific verified security defect; flag these files to the core owner before integration.

## Review baseline and evidence

Independent Claude report dated 8 December 2026: reviewed `story-radio-ui-foundation` at `042080027a0336891122273ce7597a8beddd6b18`, version 1.11.0. At intake, that branch still pointed to the reviewed commit, `main` pointed to `27708b372589e315759ce2d545e3693030056088`, and this security branch pointed to `d810b616e591734216c5a9167aa1555ff017ac49`. The report found no Critical findings; that is a limited review, not a guarantee. It did not use real native packages, audit all dependencies, contact live Supabase or measure real Kokoro performance.

Status vocabulary: **verified** means checked against current source or observed CI; **implemented** means committed but not necessarily tested; **passed** is scoped to a specific observed test; **open** means not resolved. Potential findings are risks, not reproduced device bugs unless separately established. The security branch diverges from the reviewed UI branch; no wholesale merge or replacement.

## Priority security register

| Report ID | Current evidence and disposition | Next verification or dependency |
| --- | --- | --- |
| B-12 | Fixed on security branch in 2e7af53: packaging now includes auth-preload.cjs. Linux and both Mac native verification jobs passed run 47824815396. | Live sign-in still needs testing on Linux/macOS; port to integration branch. |
| B-25 | Already implemented in d34b292 and a1c3e46: reject expired/cancelled successful exchanges and clean temporary sessions; automated account and database checks passed. Windows adapter and package passed run 47806821298. | Recheck after integration; never persist passwords. |
| P-10 | Desktop CSP implemented in d810b61; Chromium, Linux and both macOS jobs passed. Windows native run 47955374266 failed with "Failed to fetch" after audio generation; local blob fetch was missing from connect-src. 1813e98 permits local blob reads, with a new browser regression check. UI and playback runs 47981247071 and 47981246876 passed. | Windows packaged rerun, plus Android and hosted CSP assessment. No blanket unsafe-eval or remote wildcard. |
| B-15 | Verified on both baseline branches: transfer.js used prefix-only image checks and player.js inserted unquoted CSS URL. a9466a5 validates complete bounded raster data URLs on restore and on rendering; test exercises malicious backup and stored cover without CSP. | Browser regression and native suites pending at this entry. This touches shared player/transfer files; coordinate with core owner. |
| B-18 | Verified packages.yml only syntax-checked before packaging and lacked test dependencies; branch-only verification gaps. 9dfd69a adds reusable reader/browser, account-policy and playback gates, native desktop package verification, PR/main triggers and main-only signing/publication. | CI and a nonpublishing full release-gate rehearsal pending; branch protection and required checks need owner/admin review. |
| P-02 | Verified current Java and Electron updater trust release digest and size from same GitHub source. This checks integrity, not independent publisher authenticity. | Design signed version/asset manifest (offline Ed25519 key, pinned public key, reject unsigned/tampered/downgrade); separate from Android APK key. No private keys in source, chat, or ordinary CI. |
| P-03 | Source confirms mutable model URL with size check only, unverified JAR downloads, and build tooling without full independent hash/lockfile validation. | Inventory exact versions, upstream verified hashes/revisions, lockfiles, Actions SHA pinning, isolate Android signing and compare expected certificate. Full dependency scan not done. |
| P-01 | LICENSE limits original code to noncommercial use; THIRD-PARTY.txt names eSpeak NG/phonemizer and upstream terms. Report raises GPL combined-work/corresponding-source concerns. | Release review blocker: obtain legal review; identify exact bundled components, source, build instructions and obligations, including hosted meSpeak. Do not unilaterally relicense or claim compliance. |
| B-13 | Report identifies notices navigation issues across Android and Electron; not independently exercised in this pass. | Verify routes on current packages; coordinate in-app presentation with UI owner, ensure all legal texts accessible. |
| B-14 / P-20 | Current Chromium build script uses productbuild without --sign and logs previously showed missing Developer ID. Legacy macOS signing path is unreachable after non-Windows return. Clean-device behaviour untested. | Document free vs paid signing options; do not silently enroll, buy certificates, or distribute as notarised. |
| P-11 | Account code uses verified email and username; report identifies missing privacy notice, deletion and export. No live account management changes made in this pass. | Draft accurate policy and account lifecycle, export own account data, authenticated deletion with reauthentication and verified cascade; confirm controller/contact, retention and provider settings before publication. |
| P-12 | Confirmed on current hosted source and baseline mocked browser speech tests. Fix 4cc8f54 requires explicit chapter/voice consent and stops silent fallback; five focused tests passed 48034327555. | Real browser/provider and deployment verification pending; separate cache limits and integration with Core remain open. |
| P-17 | Live signup setting not inspected. UI hiding registration is not an API restriction. | Owner checks Supabase sign-up/anonymous settings; do not disable Google first-login accidentally. |
| P-05 | Potential loss of unsaved edits on close per report; current platform behaviour not reproduced. | Security/data-protection and core owners jointly verify native close handling, recovery and backups. |
| B-23/B-24 | Report reproduces concurrent overwrite and identifies recording metadata commit risk; not re-tested here. | Core owner fixes data integrity; security reviews concurrency, transaction semantics and regression evidence. |
| P-16 | Report notes selected dependency advisory and support lifecycle; no full current dependency audit done. | Audit actual packaged graph and applicable advisories before updates. |

### Cross-workstream handoff

- Core application: B-01 (Windows cross-origin isolation/threading), B-02, B-03, B-04, B-05, B-06, B-07, B-08, B-09, B-10, B-11, B-17, B-20, B-21, B-22, B-23, B-24; P-04, P-06, P-07, P-09, P-13, P-14; O-01, O-03, O-04, O-05. These are report assignments, not independent verification of each finding. Coordinate B-01 with security HTTP headers and Google callback tests; no speed claim. Review Android file/IPC security when implementing B-02/B-11. Data loss fixes remain a joint release concern.
- UI/design: B-16, B-19, O-02, P-08 presentation, B-13 notice presentation; account/consent/deletion UI is coordinated with the security owner. Do not duplicate their redesign.
- Platform decisions/owner: P-15 stable loopback port and error handling; P-18 runtime availability; P-19 ARM support; P-20 signing/device tests. Coqui XTTS-v2 integration remains with core; licence and voice-consent review remains here.

## Change log

| Commit | Scope | Verification |
| --- | --- | --- |
| 1813e984bf86e556bc059eefb9f40697fc323b48 | P-10: permit local blob reads while keeping remote connections restricted. | Chromium policy test including blob fetch and blocked remote destinations passed; playback passed. Native confirmation pending. |
| a9466a5944c63b3c3f9701746a09bc86b52c8962 | B-15: validate full cover URL, cap at 8 MiB encoded, render only validated quoted raster URLs, including legacy stored covers. | Added browser regression with crafted and legitimate backup covers; no pre-fix red run performed in this pass (report reproduced baseline). CI pending. |
| 9dfd69adf62962c2551c1affe8f4f3cc3aa60961 | B-18: release test gates and main-only publication/signing; expand Windows triggers and syntax checks. | CI initiated; no release or signing secrets accessed. Full packaging workflow not yet rehearsed. |

## Release readiness and remaining security work

Do not mark the security review complete merely because automated tests pass. Before recommending a public release: resolve licensing risk, verify publisher-signed updates and supply-chain integrity, publish an accurate privacy policy and implement account lifecycle controls, check live Supabase configuration with owner, pass native and browser regression suites, test live sign-in on the supported platforms, and coordinate integration with UI/core owners. Account persistence must use OS-protected storage with opt-in and sign-out cleanup; do not save passwords or refresh tokens in plaintext browser storage. Cloud sync must be separately opt-in; guest mode and stories stored on device remain available without an account.

All validation uses test fixtures and disposable databases unless explicitly authorised. No live database change, public release, private key access, paid service or licence change was made in this pass.

### Follow-up verification

- B-15 browser runs 47981318540 and 47981433456 failed before exercising the backup because the harness used a random port, while transfer.js enables the desktop controls only on 127.0.0.1:37941. Corrected the harness to use that exact origin; rerun pending. The other navigation/CSP checks passed. Account-policy run 47981433434 and playback run 47981433693 passed. No protection was removed to make a test pass.

### 8 December 2026 — P-12 hosted speech consent

- Owner reassigned this conversation exclusively to Backend & Security. Reopened Claude's original 509-line technical report (8 December, reviewed UI commit 0420800); verified current branch heads and open PRs #13–#20. Security baseline a5de390, UI 391a4d9, Core da8a1b4. The hosted reader had the same blob 53db67a on main, UI, Security, Core and integration PR #19. No overlapping hosted reader changes observed.
- P-12: confirmed automatic browser/default speech fallback without consent in current hosted source. This is a reproduced policy bypass in a simulated speech engine, not proof a real provider transmitted data.
- Baseline regression tests and dedicated CI: d8c1f79, af1ce40, tests/hosted-privacy.test.cjs, .github/workflows/hosted-privacy-check.yml. [Red run 48034201756](https://github.com/blackdemon-cyber/story-radio/actions/runs/48034201756): all five tests failed as expected on old behavior; actual speech calls occurred in denied and fallback fixtures.
- Fix 4cc8f54, hosted/dist/reader.js: no automatic fallback from local lightweight narration to browser speech; require explicit consent on Play/Resume for chapter text and selected voice, including default and purported local device voices; guard every speech entry, reset consent on chapter/text/voice/voice inventory change. No consent persisted; no third-party dependency added. [Green run 48034327555](https://github.com/blackdemon-cyber/story-radio/actions/runs/48034327555): all five tests and syntax check passed.
- Scope limits: VM simulated browser speech, no actual provider contacted, no production deployment or live Supabase changes. Hosted browser integration and actual provider behavior remain unverified; cache size risk is separate, coordinate with Core. Core PR #19 does not yet contain this change. Obtain review before integration; keep local-only narration available. Next: P-02 publisher-authenticated updates, P-03 pinned dependency provenance, P-01 legal inventory and P-11 privacy/account lifecycle. Release remains blocked pending integrated tests and owner approval.
