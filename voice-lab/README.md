# Voice evaluation and distribution review · 9 December 2026

These development tools are separate from the packaged reader. They use fixed public phrases only. No voice weights, runtime wheels or generated recordings are committed. No negotiated licence, endorsement or permission beyond the published grants is claimed.

## Australian English

[DataCraftsmanAustralia](https://huggingface.co/DataCraftsmanAustralia/piper-en_AU-librivox-medium) publishes en_AU-librivox-medium under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We use unchanged model files. Preserve the [complete original attribution and narrator credits](https://huggingface.co/DataCraftsmanAustralia/piper-en_AU-librivox-medium/blob/main/ATTRIBUTION.md) with any distributed copy. Give users visible credit to **Jenny (Dioco)** and the Jenny TTS dataset, source of the en_GB-jenny_dioco-medium checkpoint. The Australian training recordings are by LibriVox volunteers. Retain change history and notices. Do not impose the application's own licence on this model.

Speaker IDs follow the publisher's map. Clancy's Australian accent is uncertain per the publisher. Never certify an accent from a speaker ID. Review [Piper](https://github.com/OHF-Voice/piper1-gpl) GPL-3.0 separately, including corresponding source and compatibility before distributing a runtime. No runtime is bundled here.

## Korean

[Supertone Supertonic 3](https://huggingface.co/Supertone/supertonic-3) uses [BigScience Open RAIL-M](https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE). Security must review section 4, section 5 and Attachment A. Include enforceable downstream use restrictions, notice to users, full licence and attribution, and mark modifications before distribution. Recheck SDK and model separately. No cloning or hosted service is enabled. If those terms are unsuitable, obtain a separate agreement before shipping.

## Kokoro

[Hexgrad Kokoro v1](https://huggingface.co/hexgrad/Kokoro-82M) and [ONNX Community](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) provide the shared Apache-2.0 model and speaker vectors. The language routing follows [Hexgrad KPipeline](https://github.com/hexgrad/kokoro/blob/main/kokoro/pipeline.py). [Misaki](https://github.com/hexgrad/misaki) supplies Japanese and Mandarin processors and eSpeak conversion. [eSpeak NG](https://github.com/espeak-ng/espeak-ng), dictionaries, language datasets, ONNX Runtime and all dependencies need their own distribution review. This experiment adds no model to the installer.

## Local development preview

Use Python 3.11 in a separate virtual environment for each engine. Run from an empty scratch directory using the full path to this folder. The first command installs the engine's test dependencies. The second downloads the model and evaluates fixed phrases. Use only trusted local directories. For example, with LAB pointing to this folder on Linux and espeak-ng installed:

```sh
python -m pip install -r "$LAB/kokoro.txt"
python "$LAB/check.py" kokoro
echo 'こんにちは。' | python "$LAB/check.py" kokoro --offline --render jf_alpha sample.wav
```

For Piper and Supertonic, install the matching runtime requirements in a separate environment. Then run the following from the repository root, substituting supertonic for piper when needed. Read the terms printed by the installer before typing AGREE. Declining ends the install before the first download. Choose a new pack directory.

```sh
python voice-lab/pack.py piper ./australian-voices
export STORY_RADIO_VOICE_PACK="$PWD/australian-voices"
echo 'Welcome to Melbourne.' | python voice-lab/check.py piper --offline --render 5 sample.wav
```

For Korean, select F1–F5 or M1–M5. The model-only pack contains upstream notices, complete terms and a local acceptance record. Runtime redistribution needs a separate GPL review for Piper. The credits panel in the reader links to the offline legal files. Pack downloads are currently available through the developer installer. Kokoro identifiers are in voices.json. Only short lines up to 180 characters are accepted. The output must be a new file. Offline mode requires cached assets and refuses normal Python socket connects. This is not an OS sandbox. Use synthetic examples only until privacy review. Never send a manuscript through CI. No generated audio is published.

Development dependencies include [Supertone Python SDK](https://pypi.org/project/supertonic/1.3.1/), Piper 1.3.0, Misaki 0.9.4, [UniDic Lite 1.0.8](https://github.com/polm/unidic-lite), [fugashi](https://github.com/polm/fugashi), [NumPy](https://numpy.org/) and [Microsoft ONNX Runtime 1.22.0](https://github.com/microsoft/onnxruntime). Audit transitive versions and notices before bundling.
