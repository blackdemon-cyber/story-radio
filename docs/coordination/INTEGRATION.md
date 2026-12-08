# Integration status

Initial snapshot: 8 December 2026. Core coordinates; project owner approves major changes and publication. No merge requested or performed by security.

| PR | Source -> target | Coordination |
| --- | --- | --- |
| [#15](https://github.com/blackdemon-cyber/story-radio/pull/15) | core/windows-narration -> story-radio-security-review | Windows launcher overlaps security policy; preserve both and rerun native checks |
| [#16](https://github.com/blackdemon-cyber/story-radio/pull/16) | core/reader-reliability -> story-radio-ui-foundation | player.js overlaps B-15 security validation; retain both and test combined code |
| [#14](https://github.com/blackdemon-cyber/story-radio/pull/14) | voice-creator-credits -> main | Coordinate third-party notices and licences |
| [#13](https://github.com/blackdemon-cyber/story-radio/pull/13) | docs/local-ai-preparation -> main | Keep timing claims device-specific |

Core branch initialized at 0420800 (reviewed UI baseline) without importing any open PR. Core determines how to integrate existing topic branches. Security fixes are not yet integrated into main. Read latest PR heads and test statuses before integration. Keep release blocked pending licensing, security, integrated regression verification and owner approval. Update this shared record through PRs.

## Core handoff · 8 December 2026

[Core milestone evidence](CORE.md) is also recorded on the core branch at `3f192a3`. Both PRs passed focused checks on their original bases. Before integration, compare the latest launcher and reader changes, preserve the security policy and cover validation, then run the combined Windows, Android, Linux, macOS and reader checks. Integrated verification remains pending.

## 8 December 2026 · [Integration PR #19](https://github.com/blackdemon-cyber/story-radio/pull/19)

- Combined #15, #16 and security a5de390 on the Core baseline in 9579ffb. Reconciled launcher/electron/main.cjs, reader/index.html, reader/player.js, launcher/desktop/Launcher.java and tests/navigation.browser.cjs. Enabled package checks for Core integration branches in .github/workflows/desktop-check.yml.
- [Initial Windows run](https://github.com/blackdemon-cyber/story-radio/actions/runs/48031822099) passed callback checks but failed packaged bridge verification. Commit 24f58ef updates reader/account.js, Launcher.java and navigation.browser.cjs to handle delayed registration, retain typed input and require both native functions. Timing is a possible cause, not a confirmed diagnosis.
- [Browser regressions](https://github.com/blackdemon-cyber/story-radio/actions/runs/48032378148), [account policy](https://github.com/blackdemon-cyber/story-radio/actions/runs/48032378218) and [chapter playback](https://github.com/blackdemon-cyber/story-radio/actions/runs/48032378510) passed on 24f58ef.
- [Packaged Windows](https://github.com/blackdemon-cyber/story-radio/actions/runs/48032378162) passed the callback, native bridge and offline playback checks on 24f58ef. [Packaging](https://github.com/blackdemon-cyber/story-radio/actions/runs/48032368869) passed Linux, Intel macOS and Android debug builds. Apple Silicon passed on [9579ffb](https://github.com/blackdemon-cyber/story-radio/actions/runs/48031786756). The 24f58ef Apple Silicon run is queued.
- [Android background preparation and upgrade](https://github.com/blackdemon-cyber/story-radio/actions/runs/48031786817) passed on 9579ffb. The Windows follow-up did not trigger a fresh emulator run.
- Security review requested for the Windows handoff and Electron navigation. UI review requested for footer navigation and voice assignment behaviour. Repeat cold starts on physical Windows hardware, test on a real Android device and benchmark narration before making performance claims. Live Google sign-in remains untested. No new dependencies, signing changes or publication. Owner approval pending.
