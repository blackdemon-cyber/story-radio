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

- P-02 signed update authenticity; P-03 dependency integrity and reproducibility; P-01 GPL obligations and licensing inventory; P-11 privacy notice/account deletion/export; P-12 hosted speech consent; B-13 legal notices; B-14 macOS signing; P-17 live signup settings; secure session persistence and Android authentication. No claims of completion.
- PR #15 (core/windows-narration -> security) changes launcher/desktop/Launcher.java; coordinate COOP/COEP and CSP/auth tests. PR reports Windows run 47982708889 passed, without live login or timed speed measurement. No merge by this workstream.
- PR #16 (core/reader-reliability -> UI) changes reader/player.js and tests among other files. Preserve validStoryCover and backup validation alongside core edits. Core reports playback/browser runs passed on its head. Recheck combined branch.
- PR #14 concerns creator credits; coordinate notices and legal inventory rather than duplicate edits. PR #13 concerns narration timing documentation.
- Release blockers: unresolved licence obligations, independent update signatures, supply chain and privacy/account lifecycle, and integrated native verification. Owner approval is required. Guest access and local-first storage remain requirements.

Next: coordinate PR #15, confirm integrated Windows native verification, then design signed update manifest and dependency provenance. No passwords, private signing keys, personal account identifiers or live tokens in documentation.

## Working record

Before each development task, inspect branch heads, open PRs, coordination documents and relevant diff; after each milestone, update this file with date, changed files/commits, actual tests, failures, limitations, cross-workstream dependencies and next steps. Shared document changes go through PR review.
