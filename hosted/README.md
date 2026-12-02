# Story Radio

Create a book, name it, choose a cover design or upload an image, and write or paste chapters. Books and chapters autosave to IndexedDB in the current browser. Jump between chapters with the chapter menu or scrub between passages with the chapter-position slider. Playback continues into the next populated chapter. Listen with six English-language Kokoro AI narrators. Preview a short line, choose Surprise me for a random voice, adjust speed or pause between passages. The first neural reading loads approximately 115 MB. The AI narrators process the story on the device. Generated passages play as WAV audio through the browser media player. If neural generation fails, the player tries a lightweight voice. Browser-provided voices use the device's speech service.

## Run locally

From the repository root, with Python 3.9 or newer:

```sh
python3 scripts/prepare_assets.py
python3 -m http.server 8000 --directory dist
```

Open http://localhost:8000. To use it on a phone, deploy the contents of dist to a static HTTPS host, including the neural and narration directories. In a full checkout that already contains the model shards and runtime, skip the download step.

## Project layout

- `dist/index.html` and `dist/style.css` define the interface.
- `dist/books.js` manages the local bookshelf, covers, chapter selection and autosave.
- `dist/reader.js` handles the narrator list, playback, speed, previews and passage boundaries.
- `dist/neural/worker.mjs` loads the model and synthesises speech off the UI thread.
- `dist/narration/worker.js` provides the lightweight meSpeak fallback.
- `scripts/prepare_assets.py` restores third-party model and runtime files and verifies SHA-256 checksums.

## Contributing

Fork the repository, create a branch and submit a pull request describing your change. For playback changes, include the browser and device tested and try a multi-paragraph story with pause, resume and voice switching.

## Third-party components

Natural narrators use hexgrad's Kokoro-82M v1.0, the onnx-community quantised ONNX release, kokoro-js 1.2.1 and the Transformers.js 3.5.1 browser runtime. Voice previews are synthesised with the corresponding voice. The project bundles modifications to kokoro-js for same-origin voice loading and model configuration. The lightweight fallback uses meSpeak 2.0.2. See the accompanying component licences and upstream projects.

- https://huggingface.co/hexgrad/Kokoro-82M
- https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX
- https://github.com/hexgrad/kokoro
- https://github.com/huggingface/transformers.js
- https://github.com/mikolalysenko/mespeak
