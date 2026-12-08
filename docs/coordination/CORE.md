# Core Development & Implementation

Updated 8 December 2026 (Australia/Sydney). Core branch `story-radio-core-development` starts at UI baseline `0420800`. The following work is on topic branches awaiting integration. No release approval has been recorded.

## Windows narration · [PR #15](https://github.com/blackdemon-cyber/story-radio/pull/15)

- B-01. Changed `launcher/desktop/Launcher.java` to enable shared memory for eligible Kokoro workers on static reader responses.
- The [baseline check](https://github.com/blackdemon-cyber/story-radio/actions/runs/47982475027) failed on `b568f11`. [Windows verification](https://github.com/blackdemon-cyber/story-radio/actions/runs/47982708889) passed on `b3d06b3` with the local authentication bridge, PDF, preview and playback checks.
- Security owns the target branch. Recheck its latest policy and callback changes before merging. Live sign-in, actual thread counts and speed improvements on user hardware remain unmeasured.

## Reader and document imports · [PR #16](https://github.com/blackdemon-cyber/story-radio/pull/16)

- B-05, B-21 and B-24. Preserve voice assignments and elapsed time through ordinary edits, turn scene dividers into pauses and check the recording itself before reporting readiness. [Baseline failure](https://github.com/blackdemon-cyber/story-radio/actions/runs/47982212322) on `fe5b776`. [Playback](https://github.com/blackdemon-cyber/story-radio/actions/runs/47982372508) and [Android emulator background preparation and upgrade](https://github.com/blackdemon-cyber/story-radio/actions/runs/47982372529) passed on `2fc8a20`.
- B-06, B-08, B-09 and B-22. Preserve document text, tabs and line breaks and exclude title metadata. [Import failures](https://github.com/blackdemon-cyber/story-radio/actions/runs/47982576286) on `9b14619`. Five local import tests passed after fixes. [Chromium and Kokoro](https://github.com/blackdemon-cyber/story-radio/actions/runs/47982736540) passed on `b65a44b`. [UI checks](https://github.com/blackdemon-cyber/story-radio/actions/runs/47982796995) passed for the PR at `8243b85`.
- Files changed: `reader/player.js`, `reader/story-files.js`, `scripts/smoke.cjs`, `tests/core-reader.cjs`, `tests/story-files.test.cjs` and [docs/core-review.md](https://github.com/blackdemon-cyber/story-radio/blob/8243b85a4383d4928de9815e4db7266af7045ee8/docs/core-review.md).
- Elapsed time may point to different words after an edit. UI work on assignment visibility is pending. The stale cache test simulated a missing record. Repeat Android tests after combining the import changes and security cover validation.

## Integration queue

Preserve B-15 validation in player.js and the Windows security policy. Coordinate with UI on assignment controls and storage limits. Prioritise cross-window write safety (B-23), bounded durable caching (B-04), Android file access (B-02/B-11) and round-trip imports (B-07). Benchmark fresh chapters before adding models. Recheck third-party notices and source obligations with security before release. These milestones introduce no new dependencies. Owner approval is required for major changes and publication.

## 8 December 2026 · [Integration PR #19](https://github.com/blackdemon-cyber/story-radio/pull/19)

- Combined #15, #16 and security a5de390 on the Core baseline in 9579ffb. Reconciled launcher/electron/main.cjs, reader/index.html, reader/player.js, launcher/desktop/Launcher.java and tests/navigation.browser.cjs. Enabled package checks for Core integration branches in .github/workflows/desktop-check.yml.
- [Initial Windows run](https://github.com/blackdemon-cyber/story-radio/actions/runs/48031822099) passed callback checks but failed packaged bridge verification. Commit 24f58ef updates reader/account.js, Launcher.java and navigation.browser.cjs to handle delayed registration, retain typed input and require both native functions. Timing is a possible cause, not a confirmed diagnosis.
- [Browser regressions](https://github.com/blackdemon-cyber/story-radio/actions/runs/48032378148), [account policy](https://github.com/blackdemon-cyber/story-radio/actions/runs/48032378218) and [chapter playback](https://github.com/blackdemon-cyber/story-radio/actions/runs/48032378510) passed on 24f58ef.
- [Packaged Windows](https://github.com/blackdemon-cyber/story-radio/actions/runs/48032378162) passed the callback, native bridge and offline playback checks on 24f58ef. [Packaging](https://github.com/blackdemon-cyber/story-radio/actions/runs/48032368869) passed Linux, Intel macOS and Android debug builds. Apple Silicon passed on [9579ffb](https://github.com/blackdemon-cyber/story-radio/actions/runs/48031786756). The 24f58ef Apple Silicon run is queued.
- [Android background preparation and upgrade](https://github.com/blackdemon-cyber/story-radio/actions/runs/48031786817) passed on 9579ffb. The Windows follow-up did not trigger a fresh emulator run.
- Security review requested for the Windows handoff and Electron navigation. UI review requested for footer navigation and voice assignment behaviour. Repeat cold starts on physical Windows hardware, test on a real Android device and benchmark narration before making performance claims. Live Google sign-in remains untested. No new dependencies, signing changes or publication. Owner approval pending.
