# Backend & Security

Updated: 8 December 2026 (Australia/Melbourne). Workstream: `story-radio-security-review`.

## Latest milestone

Independent review fixes remain on the security branch; no release or live database changes. Detailed evidence: [security review register](https://github.com/blackdemon-cyber/story-radio/blob/story-radio-security-review/docs/security-review-register.md).

| Finding | Commit / files | Verification |
| --- | --- | --- |
| B-12 missing Electron authentication preload | 2e7af53, scripts/chromium_desktop.py | Linux/macOS native checks passed, 47824815396 |
| B-25 rejected Google sessions | d34b292, a1c3e46, reader/account.js, tests/account.test.cjs, SQL tests | Account/database regression checks passed; initial manual Windows login, save/reload, sign-out and cancellation passed on older build |
| P-10 desktop CSP | d810b61, 1813e98; reader/security-policy.txt, launcher/desktop/Launcher.java, launcher/electron/main.cjs, reader/index.html, reader/navigation.js, tests/navigation.browser.cjs | Chromium and Linux/macOS passed; Windows native test initially failed on blob read, later failed on auth bridge check (47981433445); Windows adapter alone passed. PR #15 reports native verification on its own head; retest integrated changes. |
| B-15 crafted backup cover | a9466a5, 125fe78; reader/player.js, reader/transfer.js, tests/navigation.browser.cjs | Initial test harness used wrong port; corrected test and full reader suite passed 47981698023. Linux/macOS passed 47981698092. |
| B-18 release gates | 9dfd69a, .github/workflows/packages.yml and reader/account/Windows workflows | Database 47981433434 and playback 47981433693 passed; full release-gate rehearsal pending. |

## Open issues and integration

- P-02 signed update authenticity; P-03 dependency integrity and reproducibility; P-01 GPL obligations and licensing inventory; P-11 privacy notice/account deletion/export; P-12 hosted speech consent implemented/tested in VM; real browser/deployment verification pending; B-13 legal notices; B-14 macOS signing; P-17 live signup settings; secure session persistence and Android authentication. No claims of completion.
- PR #15 (core/windows-narration -> security) changes launcher/desktop/Launcher.java; coordinate COOP/COEP and CSP/auth tests. PR reports Windows run 47982708889 passed, without live login or timed speed measurement. No merge by this workstream.
- PR #16 (core/reader-reliability -> UI) changes reader/player.js and tests among other files. Preserve validStoryCover and backup validation alongside core edits. Core reports playback/browser runs passed on its head. Recheck combined branch.
- PR #14 concerns creator credits; coordinate notices and legal inventory rather than duplicate edits. PR #13 concerns narration timing documentation.
- Release blockers: unresolved licence obligations, independent update signatures, supply chain and privacy/account lifecycle, and integrated native verification. Owner approval is required. Guest access and local-first storage remain requirements.

Next: coordinate PR #15, confirm integrated Windows native verification, then design signed update manifest and dependency provenance. No passwords, private signing keys, personal account identifiers or live tokens in documentation.

## Working record

Before each development task, inspect branch heads, open PRs, coordination documents and relevant diff; after each milestone, update this file with date, changed files/commits, actual tests, failures, limitations, cross-workstream dependencies and next steps. Shared document changes go through PR review.

### 8 December 2026 — P-12 hosted speech consent

- Owner reassigned this conversation exclusively to Backend & Security. Reopened Claude's original 509-line technical report (8 December, reviewed UI commit 0420800); verified current branch heads and open PRs #13–#20. Security baseline a5de390, UI 391a4d9, Core da8a1b4. The hosted reader had the same blob 53db67a on main, UI, Security, Core and integration PR #19. No overlapping hosted reader changes observed.
- P-12: confirmed automatic browser/default speech fallback without consent in current hosted source. This is a reproduced policy bypass in a simulated speech engine, not proof a real provider transmitted data.
- Baseline regression tests and dedicated CI: d8c1f79, af1ce40, tests/hosted-privacy.test.cjs, .github/workflows/hosted-privacy-check.yml. [Red run 48034201756](https://github.com/blackdemon-cyber/story-radio/actions/runs/48034201756): all five tests failed as expected on old behavior; actual speech calls occurred in denied and fallback fixtures.
- Fix 4cc8f54, hosted/dist/reader.js: no automatic fallback from local lightweight narration to browser speech; require explicit consent on Play/Resume for chapter text and selected voice, including default and purported local device voices; guard every speech entry, reset consent on chapter/text/voice/voice inventory change. No consent persisted; no third-party dependency added. [Green run 48034327555](https://github.com/blackdemon-cyber/story-radio/actions/runs/48034327555): all five tests and syntax check passed.
- Scope limits: VM simulated browser speech, no actual provider contacted, no production deployment or live Supabase changes. Hosted browser integration and actual provider behavior remain unverified; cache size risk is separate, coordinate with Core. Core PR #19 does not yet contain this change. Obtain review before integration; keep local-only narration available. Next: P-02 publisher-authenticated updates, P-03 pinned dependency provenance, P-01 legal inventory and P-11 privacy/account lifecycle. Release remains blocked pending integrated tests and owner approval.
