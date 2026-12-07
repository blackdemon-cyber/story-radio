# Optional Coqui XTTS-v2 narration — implementation plan

Status: proposed; not implemented or shipped. Kokoro remains the default offline engine.

## Design
- Add an optional desktop-only provider alongside Kokoro and Android system voices using the existing shared speech request interface in `reader/device-speech.js`.
- Use the maintained [Idiap Coqui toolkit](https://github.com/idiap/coqui-ai-TTS), with separately downloaded XTTS-v2 weights, pinned dependency versions and verified download integrity. No automatic model downloads or acceptance of licence terms.
- Run locally on the user's machine, preferably through a native launcher-managed subprocess with a narrow request/response interface; do not expose a publicly accessible TTS server. No cloud calls or story uploads.
- Display model attribution, storage requirements, explicit noncommercial licence acknowledgement, and supported device requirements before installation. Keep the full applicable upstream notices and licence text with any distributed components. Do not redistribute weights until the applicable terms have been reviewed.
- Make voices selectable for narrators and characters; custom voice references require the speaker's permission. Keep model/voice identity in audio cache keys.
- Support cancellation, errors, resource cleanup, optional hardware acceleration and an explicit Kokoro fallback. Never silently replace a character's assigned voice or send text to a remote provider.
- Keep existing Android, Android Auto, and web behaviour unchanged until separate compatible implementations are tested.

## Acceptance checks
- Verify local speech generation and playback on Windows, Linux and macOS separately.
- Measure cold start, chapter generation, memory and disk usage, CPU/GPU behaviour and cancellation with representative devices and long chapters.
- Check narrator and character assignment, voice preview, offline recordings, cache invalidation, playback resume and unchanged Kokoro behaviour.
- Confirm licence compliance and visible creator links in app settings and repository before shipping. Confirm model installation is opt-in and failures are recoverable.
- Do not mark the feature released until these checks pass.
