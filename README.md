# story-radio

> **Public beta test.** Story Radio is still being tested ahead of its full release. If something goes wrong, tell us what happened, which device you used and how we can reproduce it. [Report a bug](https://github.com/blackdemon-cyber/story-radio/issues/new?template=bug-report.yml).

A free AA reading tool for people that I don't want to pay for AI reading tools mostly for fanfic people

## Licence and copyright

Copyright © 2026 blackdemon-cyber. You may use, modify and share Story Radio’s original code for free for noncommercial purposes. Commercial use, including selling a modified version, requires prior written permission. [Read the licence](LICENSE) · [Request commercial permission](https://github.com/blackdemon-cyber/story-radio/issues/new?title=Commercial%20licence%20request) · [Third-party notices](reader/THIRD-PARTY.txt)

## AI voice credits — support the original creators

Story Radio is an independent reading and listening application. I develop the reading experience and integrate existing speech technology; I did not create or train the third-party AI voice models used by Story Radio, and I do not claim ownership of them.

The ability to offer free AI narration is made possible by the researchers, developers and contributors who share their work. If you enjoy these voices, please visit their original projects, give them a star where available, share their work, report useful feedback or contribute directly if you can. They deserve recognition for the technology behind the voices.

| Voice model or technology | Original project and creators | Availability |
| --- | --- | --- |
| Kokoro-82M | [hexgrad and contributors — model](https://huggingface.co/hexgrad/Kokoro-82M) · [source repository](https://github.com/hexgrad/kokoro) | Bundled offline narration; Apache-2.0 |
| Kokoro ONNX and browser inference | [ONNX Community model export](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) · [kokoro-js](https://www.npmjs.com/package/kokoro-js) · [Transformers.js](https://github.com/huggingface/transformers.js) | Bundled runtime |
| Additional Android Kokoro voices | [k2-fsa / sherpa-onnx contributors](https://github.com/k2-fsa/sherpa-onnx) · [Kokoro voice pack and samples](https://k2-fsa.github.io/sherpa/onnx/tts/all/Chinese-English/kokoro-multi-lang-v1_1.html) | Optional external engine |
| Coqui XTTS-v2 | [Original Coqui TTS team](https://github.com/coqui-ai/TTS) · [XTTS-v2 model](https://huggingface.co/coqui/XTTS-v2) · [Idiap Research Institute and community-maintained toolkit](https://github.com/idiap/coqui-ai-TTS) | Planned optional desktop engine; not currently included |

Device-provided voices are credited to their respective engine providers; their availability and terms vary. Story Radio is not affiliated with or endorsed by these projects.

The Story Radio licence applies to its original code, not to the third-party models or libraries. Each keeps its own licence. In particular, XTTS-v2 is subject to the [Coqui Public Model License](https://huggingface.co/coqui/XTTS-v2/blob/main/LICENSE.txt), which restricts the model and its outputs to noncommercial use; the Coqui toolkit uses MPL-2.0. Please see the [third-party notices](reader/THIRD-PARTY.txt) for bundled components and licence information.

**Thank you to the people behind these projects. Story Radio would not be possible in its current form without their work.**

### Third-party attribution policy

Story Radio credits all reused third-party code, models, fonts, assets and dependencies, not only AI voices. Before distributing a new dependency, record its source, version, licence and required copyright notices. See [third-party notices](reader/THIRD-PARTY.txt) and the in-app **Settings → Voice credits & third-party acknowledgements** in development builds. The credits list supplements, not replaces, upstream licence files.

## Download Story Radio

[Download installers from GitHub Releases](https://github.com/blackdemon-cyber/story-radio/releases/latest).

| Device | File |
| --- | --- |
| Windows x64 | Story-Radio-Windows-x64.exe |
| Debian or Ubuntu x64 | Story-Radio-Linux-x64.deb |
| MacBook with Apple Silicon | Story-Radio-macOS-arm64.dmg |
| Intel MacBook | Story-Radio-macOS-x64.dmg |
| Android | Story-Radio-Android.apk when release signing is configured, or Story-Radio-Android-preview.apk for testing |

On desktop, start Story Radio to open the reader in its own app window. On Android, open the app and use the reader directly. Open **Edit** to paste text into a chapter and choose a narrator. Open **Listen** and tap **Play**. After the chapter audio is prepared it plays continuously, with punctuation and paragraph pauses. You can use the timeline, pause, or skip 15 seconds in either direction.

Choose **Check for updates** inside Story Radio. Approve the download and the system installer, then reopen Story Radio from its usual icon. On Mac, use the PKG installer to update the copy in Applications. On Android 1.10.0 preview, open **Bookshelf backup and restore → Back up my books**. Once the permanently signed Android edition is available, install it alongside the preview and use **Restore from backup**. Check your restored books before removing the preview. Preview APKs have a separate app identity and are for testing. Desktop packages are distributed without publisher signing or notarisation.

## Why audio preparation times vary

Story Radio is designed to make AI narration accessible without requiring a paid cloud text-to-speech subscription. By default, its bundled AI voice model generates speech locally on your phone, laptop or desktop computer rather than sending your story to a remote AI server. Bundled narration works offline, and story text processed by the bundled engine stays on your device. Optional third-party voice engines have their own processing and privacy policies.

Cloud-based narration services can use powerful server hardware. Story Radio's local mode instead relies on the processing power, available memory and supported acceleration of your own device. Older or lower-powered phones and computers may therefore take considerably longer to prepare audio than newer, more powerful devices. Long chapters, battery-saving settings, heat and other active applications can also affect preparation times. The displayed time is an estimate, not a guaranteed completion time.

In the current beta, the entire chapter must be prepared before listening begins. If preparation is slow, try shorter chapters, keep the device adequately charged and ventilated, and reuse saved recordings where available. Faster local generation, progressive playback and improved caching are development priorities.

### Local-first, with room for optional cloud services

Local narration will remain the default. We may explore optional cloud-assisted narration or other cloud features if they offer practical benefits, including for users with less powerful devices. Cloud narration is not included in the current release, and availability will depend on affordability, provider limits, privacy and explicit user consent. No paid cloud narration subscription is required for bundled local voices. We will not silently send your stories to a cloud narration service or enable paid processing without appropriate consent and cost controls.

Thank you for your patience as we improve the experience across different devices.

## Reading and preparing chapters in 1.10

Open **Listen** to choose a chapter, play it, adjust volume or change speed. Open **Playback options** for saved-place controls and the sound test. In **Edit**, write directly in the chapter editor. **Book cover** and **Narrator and character voices** expand when you need them. **Help** opens the step-by-step guide.

Bundled narration uses up to four inference threads on supported devices. A session cache of up to 6 MiB can reuse recently generated passages with identical text and voice. Android device engines retain their own processing behaviour. Open Edit or preview a voice during preparation. The preview takes the next available turn between passages. Both tabs show progress and an estimated time based on completed text. Android keeps a foreground preparation service while you switch apps or lock the screen. Closing the app, force-stopping it or shutting down the device can interrupt the job. Full chapter preparation still finishes before playback starts, and saved recordings remain available as before.

## Writing recovery and listening privacy

If a chapter save fails, leave the reader open. The **Unsaved writing** panel identifies the chapter and offers **Retry save** and **Copy unsaved chapter**, even if you switch books. A failed edit stays in memory until it saves or you close the app. After a successful overwrite, **Edit → Restore previous draft** brings back the earlier text and character assignments. Each chapter keeps one local draft, captured before a new editing session, paste or substantial replacement. Drafts are excluded from bookshelf exports.

Restore checks the file and shows how many books would be added or skipped. Choose **Restore these books** to proceed, or cancel to leave the shelf untouched. Files over 32 MiB ask before the reader loads the remainder into memory.

In **Edit**, enable **Use bundled offline voices only** to temporarily read device-voice assignments with Heart. Your saved assignments return when you turn it off. Before first use of an external engine, the reader asks whether it may receive the text. In **Listen**, **Test sound** plays a short local tone at your selected volume.

## Backups, updates and offline chapters on Android

1. Open **Bookshelf backup and restore → Back up my books**. Choose a folder in Android’s file picker. The JSON backup includes books, chapter text, covers, narrator and character assignments, and listening positions.
2. To recover them, open **Restore from backup** and choose that file. Existing books are skipped. Enable the preferences checkbox to restore accessibility settings too. Generated audio is stored separately and can be prepared again.
3. In **Listen**, select a chapter and enable **Keep this chapter for offline playback**. Play it once to prepare the recording. A chapter already prepared in this session can be kept immediately. Recordings are saved in 1 MiB pieces and reused after reopening. Changing the text or assigned voices prepares a new recording. To refresh a device engine’s own speaker choice, remove the saved copy and reopen the chapter.
4. **Manage saved recordings** shows the space each chapter uses. Remove a recording to free its space and keep your book and listening place.
5. **Check for updates** selects the matching preview or production APK. After download, Story Radio checks the package identity, newer version and signing certificates before offering installation. If the installer is incompatible, the app offers to back up your bookshelf. Keep older previews containing books installed: versions before 1.7 lack the Android backup feature.

## Add Kokoro voices on Android

In **Edit → More Android voices**, follow the official download link for your phone and approve installation in Android. If the engine is already installed, return to **Edit** and choose its **Device** entry under Narrator or Character voices. Story Radio checks for installed engines when you return. Choose a speaker in the engine’s own settings. The Kokoro v1.1 Chinese/English pack lists 103 speakers. The six bundled voices also work independently.

[Official Kokoro engine downloads and voice samples](https://k2-fsa.github.io/sherpa/onnx/tts/all/Chinese-English/kokoro-multi-lang-v1_1.html)

## Source and contributions

The standalone reader is in [reader](reader), and the native launcher code is in [launcher](launcher). To build, test or contribute a change, see [BUILD.md](BUILD.md). Fork the repository and submit a pull request. The original single-file reader remains available in the repository.

The [hosted reader source](hosted) includes the bookshelf, six AI voices, voice previews, and continuous chapter playback from the deployed web edition. Its asset preparation script restores the larger third-party files and verifies their checksums.

## Read on your own computer

Install the desktop package and open Story Radio. Its built-in window loads the reader on this computer only, at `http://127.0.0.1:37941/`. Speech generation, characters, books and listening positions are local. Android runs the bundled reader on the phone. GitHub is used to distribute installers and check for optional updates.

Open **How to use Story Radio** in the reader for a step-by-step guide. In **Edit**, add a character and choose their voice. Highlight a line in the chapter and tap the character’s name below the text. Existing `Maya:` dialogue labels also work. In **Listen**, tap **Play** to prepare the recording. Playback starts automatically. A matching recording saved on the device shows **Ready to play**. Use **Save place and pause** to stop. Reopen in the same browser profile and tap **Continue listening**’s resume button to return to the saved time.

### Accessibility and update notes

Open **Accessibility** near the top of the reader to adjust button size, text size, line spacing, contrast and screen reader announcements. In **Listen**, choose **Show chapter text** to read along. **Scroll with playback** moves the text approximately with your progress. In **Edit**, add a cast member, open **Assign by sentence**, pick the sentence and character, then preview or assign the voice. **Restore position** undoes an accidental **Start over** within the current chapter.

These preferences are saved on this device. Open **What’s new** to review the current release. Turn off **Open What’s new after each update** to keep future notices collapsed. Contributors preparing a release should update `VERSION` and `reader/release.json` together. The reader and GitHub release use the same list of changes.

### The 1.2 bookshelf

Choose **New book** to start another story. Pick a saved title in **Bookshelf** to return to its last chapter, listening time, narrator, character cast, cover and speed. Books from 1.1 migrate locally in the same installation and browser profile. The app loads bookshelf titles and the selected chapter on demand. Chapter edits write just that chapter's text.

The optional replay cache keeps one generated chapter recording up to 16 MiB. Longer chapters can still play and may need to be prepared again later. The voice model is bundled once and its synthesis worker stays warm for up to 45 idle seconds for the next preview or chapter. Preparing a chapter uses processor time and memory. Background playback availability depends on the device and browser.

## Report a problem

Choose **Report a problem** in the reader, sign in to GitHub, and submit the form. Include the device and what happened. Everyone can [browse existing reports](https://github.com/blackdemon-cyber/story-radio/issues), follow the discussion, and see which issues have been closed. [Open the bug report form](https://github.com/blackdemon-cyber/story-radio/issues/new?template=bug-report.yml).
