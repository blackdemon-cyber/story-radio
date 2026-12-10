# International voices · 9 December 2026

## Voice Studio handoff

Use window.storyRadioVoices.list({available:true}) for this build's local Kokoro choices. Optional filters include engine, language (en or en-GB), accent and favouritesOnly. setFavourite(id,boolean) returns whether local persistence succeeded. No manuscript, account or network access is needed. Existing selectors still use names, including device voices. This API covers Kokoro only. Availability describes packaged assets, not a hardware self-test. Keep unavailable records out of preview, narration and casting. Do not infer accents beyond the published locale. UI owns visible filter and favourite controls.

[Hexgrad's catalogue](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md) defines 54 IDs. [ONNX Community](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) supplies one shared q8 model. [kokoro-js 1.2.1](https://www.npmjs.com/package/kokoro-js/v/1.2.1) provides English speaker vectors and en-US/en-GB phonemisation. Preserve the six legacy keys and default order. No changes to manuscript schema or playback rate. Keep the existing Apache 2.0 notices and audit bundled eSpeak NG GPL obligations with Security before release.

Japanese and Mandarin require dedicated tokenisation and grapheme-to-phoneme processing before inference. Evaluate Misaki ja and zh separately with dictionary licensing and offline packaging. Hindi, Spanish, Brazilian Portuguese, Italian and French also require verified non-English paths. Never send them through the English frontend. Next fixtures include 東京駅で会いましょう。, 今天下午三点见。 and 오늘 오후 세 시에 만나요. Check readings, numbers, punctuation and names with native listeners. Machine output alone cannot establish pronunciation.

## Optional packs under evaluation

- [DataCraftsmanAustralia Piper LibriVox medium](https://huggingface.co/DataCraftsmanAustralia/piper-en_AU-librivox-medium) lists 77 MB, 22050 Hz, speaker IDs 0–9. Male IDs 0, 4, 5, 6 and female IDs 1, 2, 3, 7, 8, 9. Model card declares CC BY 4.0. Preserve [narrator credits](https://huggingface.co/DataCraftsmanAustralia/piper-en_AU-librivox-medium/blob/main/ATTRIBUTION.md), licence and changes. Review [Piper GPL-3.0](https://github.com/OHF-Voice/piper1-gpl) separately. Test the Australian frontend on Geelong, Canberra and Wagga Wagga. No pronunciation or runtime approval.
- [Supertone Supertonic 3](https://huggingface.co/Supertone/supertonic-3) has F1–F5 and M1–M5. [Sherpa-ONNX Korean example](https://k2-fsa.github.io/sherpa/onnx/tts/all/Korean/supertonic-3-ko.html) lists en ko ja ar bg cs da de el es et fi fr hi hr hu id it lt lv nl pl pt ro ru sk sl sv tr uk vi. Prioritise ko. Security must review [Open RAIL-M](https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE) use restrictions and downstream terms. No redistribution approved.
- Meta MMS [Thai](https://huggingface.co/facebook/mms-tts-tha), [Tagalog](https://huggingface.co/facebook/mms-tts-tgl) and [Swahili](https://huggingface.co/facebook/mms-tts-swh) are non-commercial candidates only (CC BY-NC 4.0). Tagalog needs separate Filipino suitability review. [ASLP-lab WSYue-TTS](https://huggingface.co/ASLP-lab/WSYue-TTS) is a Cantonese candidate pending dependency, provenance and runtime review. XTTS-v2 stays optional and unbundled.

For future packs, separate the runtime from the engine and identify speakers by model revision and speaker ID. Download only after explicit consent, validate a pinned manifest and available storage before activation, reuse weights and keep the last working revision on failure. Require offline playback, long chapters, cancellation, native QA, CPU, peak memory and storage benchmarks per target before release. No new provider, cloning or upload functionality is enabled.

## First synthesis baseline

[Linux Chromium run 48198905270](https://github.com/blackdemon-cyber/story-radio/actions/runs/48198905270) at 47f252e generated one short English sentence per ID using a single local worker. Timing includes initial startup for Heart. The shared q8 model is 92,361,116 bytes. The SHA-256 file records first-build observations, not independent publisher signatures. Check upstream provenance separately before release.

| ID | Wall ms | Samples at 24 kHz |
| --- | ---: | ---: |
| af_heart | 8525 | 49200 |
| af_alloy | 6584 | 63000 |
| af_aoede | 4706 | 52200 |
| af_bella | 4264 | 53400 |
| af_jessica | 4350 | 54600 |
| af_kore | 4071 | 51000 |
| af_nicole | 5399 | 67800 |
| af_nova | 4857 | 61800 |
| af_river | 4383 | 55200 |
| af_sarah | 4978 | 63000 |
| af_sky | 4481 | 56400 |
| am_adam | 4425 | 55800 |
| am_echo | 4756 | 60600 |
| am_eric | 4240 | 53400 |
| am_fenrir | 3845 | 48600 |
| am_liam | 4287 | 54600 |
| am_michael | 4521 | 57000 |
| am_onyx | 4835 | 61800 |
| am_puck | 3770 | 48000 |
| am_santa | 4145 | 52200 |
| bf_alice | 4662 | 58200 |
| bf_emma | 4514 | 57600 |
| bf_isabella | 4727 | 60000 |
| bf_lily | 4604 | 58200 |
| bm_daniel | 4462 | 56400 |
| bm_fable | 5091 | 65400 |
| bm_george | 4857 | 62400 |
| bm_lewis | 4793 | 61200 |
