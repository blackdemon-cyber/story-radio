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

## 8 December 2026 · [Recovery PR #21](https://github.com/blackdemon-cyber/story-radio/pull/21)

Stacked on #19 (24f58ef). [Apple Silicon packaging](https://github.com/blackdemon-cyber/story-radio/actions/runs/48032368869) also passed for #19. UI 39510b3 and Security 6db06e0 have advanced independently and need a separate integration pass.

- B-03. ff61534 adds an explicit restore-all-as-copies choice in reader/transfer.js when IDs overlap. The normal action skips duplicates. Fresh IDs isolate books, text, cast, ranges and chapter checkpoints. A text collision aborts the transaction. Copies consume additional storage. Offline audio needs regeneration.
- 6dbce1f extends tests/core-reader.cjs and .github/workflows/reader-check.yml. [Browser playback and restore](https://github.com/blackdemon-cyber/story-radio/actions/runs/48047210168) and [UI checks](https://github.com/blackdemon-cyber/story-radio/actions/runs/48047220222) passed. Verified cancellation, skipped duplicates by default, multiple chapters, selection, original and copy after reload, and transaction rollback when a newer text key appears after preview. Local Chromium could not launch because the executable was missing. Node syntax checks and five document tests passed locally.
- UI to review the recovery control and wording. Security to review the import boundary. B-23 remains open for concurrent edits outside restore. No physical-device test, new dependencies, automatic uploads, destructive replacement or release. Next test simultaneous autosaves and quota failures before adding trash or history.
- [Windows packaged reader and authentication](https://github.com/blackdemon-cyber/story-radio/actions/runs/48047220200) passed on 6dbce1f. The native smoke test does not exercise the physical file picker.

## Approved roadmap · 8 December 2026

These stages are a proposed delivery sequence. Existing features need regression checks before extending them.

1. Protect manuscripts. Start with copy recovery (#21), then cross-window revision checks (B-23), bounded draft history, trash and undo. Test interrupted saves, quota errors and recovery with voice ranges before enabling permanent deletion. Keep security cover checks and address Android file access and round-trip imports.
2. Protect offline playback. Benchmark cold start and first audio, then add bounded resumable caching, progressive synthesis and cancellation. Verify seek, speed, chapter switching, sleep, read-along, narrator and offline state, lock screen, background and resume on real devices. Investigate CPU, GPU and Android Auto separately.
3. Expose local library data to UI. Separate opens, edits and listening checkpoints. Verify covers, continue listening, progress, recent manuscripts, create/import shortcuts, grid/list, search, sorting, favourites and collections.
4. Extend the studio. Preserve range offsets through reordering, find/replace and compatible rich-text import/export. Add counts, spelling, grammar, goals, focus, autosave history, character profiles, relationships, worldbuilding, outlines, plot notes, personal notes, dialogue casting and pronunciation.
5. Voice library and opt-in assistance. Verify previews, engine/language metadata, roles and attribution. Review licences and consent before new models, XTTS-v2 or cloning. Coordinate local and hosted provider adapters with Security for ChatGPT, Claude, Gemini and compatible providers. Explicit user-selected content only, no automatic transmissions or required subscription.

Each stage needs independent tests, UI and Security review for shared surfaces, third-party notices and owner approval before publication. No physical-device results are implied by CI.

## 9 December 2026 · [International voices #23](https://github.com/blackdemon-cyber/story-radio/pull/23)

Core base 2417f8c. Commits 47f252e and fe79f6e touch reader/player.js, reader/THIRD-PARTY.txt, scripts/prepare.py, scripts/kokoro-sha256.json, scripts/smoke.cjs, tests/kokoro-catalogue.cjs, tests/navigation.browser.cjs and docs/international-voices.md. No manuscript migration or provider calls.

- [First Linux Chromium run](https://github.com/blackdemon-cyber/story-radio/actions/runs/48198905270) produced finite, non-silent 24 kHz samples for all 28 English IDs through the local Story Radio worker. One short sentence each. Wall time 3.77–8.53 seconds, median 4.56 seconds, 133.13 seconds total including first load. No claim about human-rated quality, sustained throughput or phone performance.
- Matched the 92,361,116-byte q8 model and all 28 bundled .bin SHA-256 values against the corresponding [ONNX Community files](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/tree/main/voices) and [model](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/blob/main/onnx/model_quantized.onnx). The other four digests are build baselines. About 11.5 MB extra uncompressed for 22 additional vectors at approximately 522 kB each.
- Keep the remaining 26 IDs unavailable. Validate Japanese and Mandarin frontends separately. Australian Piper, Korean Supertonic and other candidates remain research only. Require Security review of GPL, attribution, Open RAIL-M and pack integrity. UI to connect the filter and favourite API. Preserve #19, #21 and #22 changes to player, tests and navigation when integrating. No release.
- Outstanding checks include long books, native-language listening, CPU and peak memory, physical Android and native desktop packages. Do not treat one automated sentence as linguistic acceptance.
- fe79f6e passed [33 build digests and repeat synthesis, bookshelf and playback](https://github.com/blackdemon-cyber/story-radio/actions/runs/48199481287), [UI navigation](https://github.com/blackdemon-cyber/story-radio/actions/runs/48199488373) and [Android emulator background and upgrade checks](https://github.com/blackdemon-cyber/story-radio/actions/runs/48199481223). Android did not test every speaker.

## 9 December 2026 · [Local multilingual voice previews, PR #24](https://github.com/blackdemon-cyber/story-radio/pull/24)

Stacked on #23. Changes cover voice-lab/check.py, voices.json, three engine requirements files, voice-lab/README.md and .github/workflows/local-languages.yml. The developer preview renders a short line to a local WAV. The packaged Voice Studio still needs an engine bridge and optional offline packs.

- [436d8fe](https://github.com/blackdemon-cyber/story-radio/actions/runs/48200488057) exercised all ten Australian Piper speaker IDs and ten Supertonic 3 Korean presets. The first Kokoro run exposed a missing Japanese dictionary. UniDic Lite enabled Japanese at [20f97de](https://github.com/blackdemon-cyber/story-radio/actions/runs/48201057834).
- [7428725](https://github.com/blackdemon-cyber/story-radio/actions/runs/48201342904) exposed intermittent q8 waveform failures for jf_gongitsune, hf_alpha and pm_santa. The underlying cause remains open.
- [cbe955b verification](https://github.com/blackdemon-cyber/story-radio/actions/runs/48248937656) passed all 26 non-English Kokoro speakers with pinned full-precision ONNX weights, all 10 Piper speakers and all 10 Supertonic presets. One fixed sentence per language, a cached repeat per speaker with network connects disabled in Python, and an additional offline WAV per engine. Formats were mono PCM16, 24 kHz Kokoro, 22.05 kHz Piper and 44.1 kHz Supertonic. This is Linux CPU verification. Long chapters, human pronunciation review, OS-wide network isolation and native desktop/Android integration remain pending.
- Kokoro test model weighs 325,532,232 bytes. Peak process memory including setup was 1,043,752 KiB (Kokoro), 311,656 KiB (Piper) and 615,076 KiB (Supertonic). Benchmark on physical devices before selecting packs for distribution.
- [Licence review and usage](https://github.com/blackdemon-cyber/story-radio/blob/cbe955ba8149a3d2defa64b7bfdd962e98b5fee4/voice-lab/README.md). Piper model CC BY 4.0 requires credits including Jenny (Dioco). Review GPL runtime distribution separately. Supertonic Open RAIL-M requires enforceable downstream restrictions. Use the published grants and obtain owner and Security review of the actual distribution. UI can plan pack states while app integration proceeds. No release requested.

## 9 December 2026 · [Optional voice pack distribution #25](https://github.com/blackdemon-cyber/story-radio/pull/25)

Stacked on #24. 1759a61 adds the pack installer, pinned manifests and offline notices. d47e673 connects verified installs to the Python preview and adds local usage instructions. ebac929 builds the standalone Python installer ZIP and tests integrity and terms changes. Files include reader/index.html, reader/legal/voice-packs/, voice-lab/{pack.py,packs.json,check.py,README.md,INSTALL.md,build_installer.py,test_packs.py}, and the voice pack distribution and local language workflows.

[Distribution verification](https://github.com/blackdemon-cyber/story-radio/actions/runs/48258451605) fetched and checked four upstream Piper files and eighteen Supertonic files from pinned revisions. The kit includes original notices, CC BY 4.0, Jenny (Dioco) credits and Open RAIL-M including Attachment A. Tests exercised refusal before download, interrupted transfer, stale acceptance, altered files, offline notices and cancellation from the extracted ZIP. An initial upstream CC text fetch returned HTTP 403. The kit uses the SPDX v3.26.0 CC-BY-4.0 text.

The receipt records pack revision, terms digest and UTC acceptance time locally. The optional installer contains model setup only. Native in-app installation, long-form mobile testing and owner approval remain open. Security to review agreement presentation and redistribution of runtimes separately. UI to retain offline credits links alongside #22. No paid service or publication.

[All three local synthesis checks](https://github.com/blackdemon-cyber/story-radio/actions/runs/48258451598) and [UI regressions](https://github.com/blackdemon-cyber/story-radio/actions/runs/48258459734) passed on ebac929. Piper and Supertonic rendered offline WAVs using installed packs.
