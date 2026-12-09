# Install an optional Story Radio voice pack

This development installer downloads a model and its notices for local use with the Story Radio developer preview. Requires Python 3.9 or later and an internet connection for installation. The preview runtime is installed separately.

1. Extract the entire ZIP. Open a terminal in the extracted directory.
2. Choose an engine. Run `python voice-lab/pack.py piper australian-voices` or `python voice-lab/pack.py supertonic korean-voices`. Use `python3` if that is the name on your system.
3. Read the terms printed on screen. Type AGREE to install, or press Enter to cancel. Choose a new directory for each revision.
4. The destination contains the model, original notices and a local acceptance receipt. Keep them together. Set STORY_RADIO_VOICE_PACK to that directory for the corresponding developer preview.

For offline review before installation, open the files under reader/legal/voice-packs. For playback setup, see the [voice preview guide](https://github.com/blackdemon-cyber/story-radio/blob/core/voice-pack-terms/voice-lab/README.md).
