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

## 8 December 2026 · [Recovery PR #21](https://github.com/blackdemon-cyber/story-radio/pull/21)

Stacked on #19 (24f58ef). [Apple Silicon packaging](https://github.com/blackdemon-cyber/story-radio/actions/runs/48032368869) also passed for #19. UI 39510b3 and Security 6db06e0 have advanced independently and need a separate integration pass.

- B-03. ff61534 adds an explicit restore-all-as-copies choice in reader/transfer.js when IDs overlap. The normal action skips duplicates. Fresh IDs isolate books, text, cast, ranges and chapter checkpoints. A text collision aborts the transaction. Copies consume additional storage. Offline audio needs regeneration.
- 6dbce1f extends tests/core-reader.cjs and .github/workflows/reader-check.yml. [Browser playback and restore](https://github.com/blackdemon-cyber/story-radio/actions/runs/48047210168) and [UI checks](https://github.com/blackdemon-cyber/story-radio/actions/runs/48047220222) passed. Verified cancellation, skipped duplicates by default, multiple chapters, selection, original and copy after reload, and transaction rollback when a newer text key appears after preview. Local Chromium could not launch because the executable was missing. Node syntax checks and five document tests passed locally.
- UI to review the recovery control and wording. Security to review the import boundary. B-23 remains open for concurrent edits outside restore. No physical-device test, new dependencies, automatic uploads, destructive replacement or release. Next test simultaneous autosaves and quota failures before adding trash or history.
- [Windows packaged reader and authentication](https://github.com/blackdemon-cyber/story-radio/actions/runs/48047220200) passed on 6dbce1f. The native smoke test does not exercise the physical file picker.

## 9 December 2026 · [International voices #23](https://github.com/blackdemon-cyber/story-radio/pull/23)

Core base 2417f8c. Commits 47f252e and fe79f6e touch reader/player.js, reader/THIRD-PARTY.txt, scripts/prepare.py, scripts/kokoro-sha256.json, scripts/smoke.cjs, tests/kokoro-catalogue.cjs, tests/navigation.browser.cjs and docs/international-voices.md. No manuscript migration or provider calls.

- [First Linux Chromium run](https://github.com/blackdemon-cyber/story-radio/actions/runs/48198905270) produced finite, non-silent 24 kHz samples for all 28 English IDs through the local Story Radio worker. One short sentence each. Wall time 3.77–8.53 seconds, median 4.56 seconds, 133.13 seconds total including first load. No claim about human-rated quality, sustained throughput or phone performance.
- Matched the 92,361,116-byte q8 model and all 28 bundled .bin SHA-256 values against the corresponding [ONNX Community files](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/tree/main/voices) and [model](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/blob/main/onnx/model_quantized.onnx). The other four digests are build baselines. About 11.5 MB extra uncompressed for 22 additional vectors at approximately 522 kB each.
- Keep the remaining 26 IDs unavailable. Validate Japanese and Mandarin frontends separately. Australian Piper, Korean Supertonic and other candidates remain research only. Require Security review of GPL, attribution, Open RAIL-M and pack integrity. UI to connect the filter and favourite API. Preserve #19, #21 and #22 changes to player, tests and navigation when integrating. No release.
- Outstanding checks include long books, native-language listening, CPU and peak memory, physical Android and native desktop packages. Do not treat one automated sentence as linguistic acceptance.
- fe79f6e passed [33 build digests and repeat synthesis, bookshelf and playback](https://github.com/blackdemon-cyber/story-radio/actions/runs/48199481287), [UI navigation](https://github.com/blackdemon-cyber/story-radio/actions/runs/48199488373) and [Android emulator background and upgrade checks](https://github.com/blackdemon-cyber/story-radio/actions/runs/48199481223). Android did not test every speaker.
