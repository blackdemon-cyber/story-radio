# Story Radio development roadmap

Status applies to the development branch, not the installed public beta.

1. Reusable responsive UI foundation — initial implementation complete.
2. Writing Studio — chapter ordering, local multi-format import/export and initial recovery implemented; native tests pending.
3. Navigation — nine local routes; desktop/tablet/mobile Chromium integration checks passed.
4. Error recovery and data protection — initial save recovery, import/restore locking and update safeguards implemented; latest browser checks passed; native failure scenarios pending.
5. Supabase authentication and usernames — owner reports profile migration and Google OAuth provider configured; first development account UI, email/password login and private username code added. Live tests, registration/recovery callbacks, Google sign-in and native session security pending.
6. Optional cloud synchronisation — pending authenticated, user-scoped storage and consent.
7. AI character detection — pending.
8. Audiobook preparation and rendering performance — dedicated required stage, before final audiobook improvements and release.
9. Audiobook and voice management improvements — pending.
10. Automated and native-device testing — ongoing.
11. Beta release — gated on testing and explicit release approval.

## Stage 8 — preparation and rendering speed

Owner-reported issue: the current UI can estimate 241 minutes for preparing a long chapter. Treat this as a reported estimate, not a measured completion time.

Owner's maximum desired full-preparation times:
- Very short chapter: 10 minutes.
- Short chapter: 20 minutes.
- Long chapter: 40 minutes.

For repeatable initial benchmarks, use 500, 1,500 and 5,000 words respectively, with approximately equivalent dialogue and narrator workloads. These are provisional benchmark sizes, not user-mandated definitions. Also test a larger 10,000-word stress case, and measure the actual reported problem chapter when supplied. A 241-to-40-minute improvement for an equivalent workload would be approximately 6x.

Targets are performance goals, not promises for arbitrary hardware or chapter length. Measure cold and warm runs on reference desktop and Android hardware, capture device/engine/backend, word count, voices, first-audio latency, complete render duration, real-time factor, peak memory, CPU/GPU utilisation and thermal stability. Do not count early playback alone as improved full render time.

### Investigated current bottlenecks
- reader/player.js read() awaits each speech segment in sequence; playback starts after all segments are assembled into WAV.
- reader/voice-worker.js initialises the quantised Kokoro model on WASM; threading is conditional on cross-origin isolation and device capabilities. A fallback to single-thread mode exists.
- reader/device-speech.js serialises speech and previews through a shared queue; this protects Android engine correctness but limits concurrency.
- Session speech cache is bounded at 6 MiB; the recent full recording cache is limited to one 16 MiB recording (with separate Android offline retention). Large chapters may therefore be generated again.

### Implementation order
1. Add local timing instrumentation and repeatable benchmark scripts; separate model startup, inference, audio assembly and storage from UI estimates.
2. Benchmark supported hardware-accelerated backends (including WebGPU/native where appropriate) and safe thread settings; keep CPU fallback and avoid runtime remote model downloads.
3. Evaluate bounded parallelism or model batching, without assuming more workers are faster. Preserve segment ordering, distinct voices, dialogue assignments, cancellation, responsiveness, and sample-rate correctness. Avoid excess memory and overheating.
4. Implement progressive playback from the first playable section while the remainder prepares. Measure first-audio latency independently; target seconds where feasible, not a guaranteed number.
5. Persist completed segments using versioned text/voice/settings signatures and bounded storage. Resume interrupted preparation rather than restart from zero; invalidate only affected content. Preserve existing saved recordings and opt-in retention.
6. Offer quality/performance controls only where benchmarks establish meaningful tradeoffs. Default to a balanced local mode; do not silently reduce voice quality, remove voices or send text to a remote service.
7. Calibrate progress and ETA from measured throughput, distinguish remaining generation from completed playback, and show actionable errors and device limitations.
8. Re-run the benchmark matrix and regression tests. Document achieved times, shortfalls and supported reference hardware. Keep the development branch separate from the released app.

Acceptance: all three time targets assessed on declared reference devices, full chapter audio correctly ordered, no text loss, no regressions in voice casting or saved progress, no forced cloud service or paid API. Final release must not claim targets met without measured evidence.
