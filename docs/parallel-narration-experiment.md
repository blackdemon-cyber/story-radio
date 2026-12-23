# Dual-engine narration: feasibility experiment (#26)

**Status: experiment, plus an opt-in desktop trial** (branch `claude/parallel-narration-trial`, owner approved building it). The trial is off by default. See *Desktop trial* below and `docs/parallel-narration-trial-test.md`. Progressive narration (#34) and its
test builds at `fa452ec` are unchanged. Adoption needs lead review and an owner decision.

## What was built

- `reader/narration-pool.js`: `runOrdered()` renders groups on several engines and delivers them strictly in chapter order.
  - Work ahead of the next undelivered group is bounded: the window is engines + 1 groups, in flight plus buffered.
  - A failed engine is retired, and its group is retried on the remaining engines. With no engine left, the run fails.
  - Cancellation (an `AbortSignal`) stops dispatch and delivery at once, and the run settles without waiting for in-flight renders. See *Scheduler hardening* below.
  - Unit tests: `tests/narration-pool.test.cjs`, run by `scripts/smoke.cjs`.
- `scripts/parallel-narration-benchmark.cjs`: a manual benchmark with the real bundled engines (`voice-worker.js`, the app's message format).
  - It uses the app's own `spokenGroups()` and assembles the final WAV the way `read()` does.

Configurations are written `<engines>x<threads>`. The threads are either 1 (`voice-worker.js?single`) or the worker's default, which is 2 threads on a 4–8-core machine.

## Method

- Machine: 4 vCPU cloud container, Chromium headless, cross-origin isolated. `deviceMemory` reports 16.
- Chapter: 1,516 characters of fixed original text, 8 spoken groups (paragraphs of about 190 characters), 92.9 s of audio, voice `af_heart`.
- Runs: 3 interleaved rounds of 1x2 → 2x2 → 2x1. Each run used a fresh browser context, so the engines started cold. The OS file cache was warm, after one discarded priming run.
- Then one cancellation trial and one engine-failure trial with 2x2.
- Memory and CPU: RSS and CPU time of the whole Chromium process tree, from `/proc`, sampled every 250 ms.
- Responsiveness: main-thread timer lag (50 ms interval) and long tasks.
- Playback at 1x, 1.5x and 2x: replayed from the measured delivery times with the app's adaptive start/resume policy (`StoryNarration.adaptiveDecision`).
  - The replay uses the effective rate: elapsed time per character delivered. Summing per-group times would double-count the overlapping work of two engines.
- Raw data, one JSON line per run: `docs/data/parallel-narration-2026-12-23.jsonl`.

Reproduce:

```
python scripts/serve_smoke.py &
node scripts/parallel-narration-benchmark.cjs --pairs 3 --chars 1500 --alternatives 2x1 --out parallel.jsonl
```

## Results

The machine's speed drifted during the session: the same configuration varied by up to 1.7x between rounds. That is why the runs are interleaved and compared pair by pair.

| | 1x2 (today) | 2x2 | 2x1 |
|---|---|---|---|
| Total preparation, rounds 1/2/3 (s) | 417 / 337 / 255 | 221 / 135 / 128 | 250 / 179 / 177 |
| Preparation per second of audio | 4.49 / 3.63 / 2.74 | 2.38 / 1.46 / 1.38 | 2.69 / 1.93 / 1.90 |
| Speed-up vs 1x2 in the same round | — | **1.88 / 2.49 / 1.99** | 1.67 / 1.89 / 1.44 |
| First group ready (s) | 72 / 76 / 46 | 85 / 49 / 46 | 80 / 64 / 63 |
| Engine start-up, both engines (s) | 3.7 / 4.2 / 2.8 | 6.0 / 4.1 / 3.5 | 5.4 / 3.9 / 3.5 |
| Peak RSS, whole browser (MiB) | 1,577 / 1,573 / 1,577 | 2,021 / 2,121 / 2,015 | 2,059 / 2,055 / 2,069 |
| RSS after engines terminated (MiB; before ≈ 855–860) | 861 / 862 / 868 | 871 / 872 / 872 | 861 / 870 / 861 |
| Average cores busy (of 4) | 1.5 | 2.9 | 2.0 |
| Main-thread lag p95 / max (ms) | 0 / ≤30 | ≤3 / ≤23 | 0 / ≤18 |
| Long tasks on the main thread | 0 | 0 | 0 |
| Out-of-order completions / most buffered | 0 / 1 | 3–4 / 2 | 4 / 2 |

Replayed playback with the adaptive policy. First speech is in seconds from the start of rendering:

| Speed | 1x2 | 2x2 | 2x1 |
|---|---|---|---|
| 1x | 388 / 320 / 190 | 187 / 70 / 65 | 191 / 148 / 144 |
| 1.5x | starts at the end | 221 (end) / 112 / 105 | starts at the end |
| 2x | starts at the end | starts at the end | starts at the end |
| Underruns, all runs | 0 | 0 | 0 |

**Output equivalence:** all 8 groups and the final WAV are byte-identical across every configuration, including 1 versus 2 threads and the failure trial. The SHA-256 values are in the raw data.

**Cancellation (2x2):**
- Cancelled after two groups were delivered, and both engines were terminated.
- No group was delivered after the cancel, and nothing was dispatched after it.
- RSS 3 s later: 849 MiB, back at the pre-run level.

**Engine failure (2x2):**
- One engine was terminated after the first delivery. Its group was retried on the other engine, and the chapter completed on one engine in 214 s.
- The output was in order and the final WAV identical to the single-engine run.

## Findings

1. **Throughput roughly doubles with two engines of two threads** (median 1.99x over the same round). It uses about 2.9 of 4 cores. Two engines of one thread give about 1.7x using about 2 cores.
2. **It is not real time on this machine** for paragraphs of this length (1.4–2.4 s of preparation per second of audio). Progressive playback at 1x starts about 2–5x sooner than with one engine, with no underruns. At 1.5x and 2x it still mostly waits until the end.
   - The earlier single-run figure (1.06) used shorter paragraphs. Longer groups cost more per character.
3. **The first group is not faster**: two engines start groups 0 and 1 together and share the cores. Time to first speech improves only through the policy's higher measured rate.
   - A shorter first group is a separate question, because it changes group boundaries, prosody and the cache identity. It was not tested here, as agreed.
4. **Memory: about +450–550 MiB peak for a second engine** (one more model and runtime instance). It is released when the engine is terminated (≤ +15 MiB residual).
5. **The main thread stayed responsive** in these runs. The machine as a whole was not: 2x2 leaves about one core for everything else.

## Limits and unknowns

- **One machine.** These results are from one 4-vCPU cloud container in headless Chromium, not the owner's laptop or phone. No physical device was tested.
- **Memory APIs.** `navigator.hardwareConcurrency` and `navigator.deviceMemory` (capped, rounded, absent in some browsers) do not say how much RAM is free. `performance.memory` is Chromium-only and covers the JS heap, not workers or WASM. A safe enable rule would need a measured attempt with a fallback, not a capability guess.
- **Desktop app.** The Windows app uses SWT with the Edge WebView2, and its memory and threading limits were not measured here. Android uses the system WebView with tighter memory, so no Android parallel mode is proposed.
- **Battery, heat and sustained throttling** on laptops and phones are unknown.
- **Background tabs** may be throttled further with two engines. Not measured.

## Scheduler hardening after lead review

The lead review of `aa44e1b` found a settlement bug:
- If a fast engine waited on a full window while group 0 was pending, and the run was then cancelled before group 0 resolved successfully, the run promise never settled.
- A check against the old code confirms it: still pending after 1 s.

`runOrdered()` now has:
- **Cancellation through an `AbortSignal`.** The run settles at once, wakes every waiting engine, and delivers or dispatches nothing more.
- **Its own `AbortSignal` for each render.** The pool aborts it on cancel, failure or time-out, and the caller stops that engine (the benchmark terminates the worker). The pool never creates or terminates engines.
- **Bounded settlement.** The promise settles on cancel, failure or completion without waiting for in-flight renders, and late results are ignored (`lateIgnored`).
- **An optional per-render time-out** for a stalled engine. The stalled render is aborted and its group retried on another engine. If every engine stalls, the run fails within the limit.
- **Contained `onResult` exceptions.** If `onResult` throws, the run fails, aborts the other in-flight renders and dispatches nothing more.
- **A count of work actually dispatched** (`dispatched`). The benchmark separately counts renders that start after a cancel.
- **No render after a cancel** (follow-up review of `4987f78`):
  - The queued render checks the run state and its signal before calling `render`, so an abort right after `runOrdered()` returns, or from inside another render, starts no work.
  - `dispatched` counts actual `render` calls.
  - Time-out timers are cleared when the run ends, even if a caller never settles a render.
  - The benchmark's engine wrapper refuses an already-aborted signal.

`tests/narration-pool.test.cjs` uses hand-controlled renders, not timers, and covers these cases:
- In-order delivery with the window bound.
- The full-window cancel with an idle waiting engine and a late successful result.
- A signal that is already cancelled, an abort immediately after `runOrdered()` returns, a cancel from inside the first render, and no time-out firing after a cancel or failure.
- Start-up failure (a synchronous throw).
- A mid-chapter failure retried in order.
- All engines failing.
- A stalled engine, and all engines stalled.
- `onResult` throwing.
- One engine, zero groups, and no engines.

The benchmark now exits non-zero after writing its rows when it finds any of these:
- An unexpected error.
- A missing or incomplete result.
- Output that differs from the single-engine reference.
- A cancel run that did not cancel, or delivered or dispatched anything after the cancel.
- A failure trial without exactly one retired engine.

The throughput behaviour is unchanged, so the long measurements above were not rerun.

## Proposal: desktop-only prototype (needs an owner decision; not implemented)

- **Switch:** a separate local test flag (`radio:parallel-narration`), off by default. It is not tied to the progressive narration checkbox and is never turned on automatically.
- **Where:** the desktop app and desktop browsers only. Android stays on one engine.
- **Engines:** at most 2 bundled engines, keeping the worker's existing thread choice. Device voices stay serialized.
- **No RAM guess:** `hardwareConcurrency`/`deviceMemory` only decide whether to *offer* the flag, never whether there is free memory.
  - The second engine starts only after the first is ready.
  - If it fails to start, fails during a chapter or stalls past a time limit, the chapter continues on one engine and says so in the narration diagnostics.
- **Integration points in `read()`:**
  - The generation ticket (`sequence`) aborts the pool's signal on stop, chapter, voice or text change. Every worker is terminated on that abort.
  - Groups still reach `groupReady()` contiguously.
  - The session clip cache (`recentSpeech`) keeps its `[voice, line]` keys.
  - The final WAV, the `recent` recording and its hash are unchanged, because the output is byte-identical.
- **Progressive start policy:** must use the effective rate (wall time per character delivered).
- **Before any adoption:**
  - An actual playback benchmark with the app's `<audio>` path, not a replay.
  - Owner laptop checks of memory, heat, battery and fan.
  - The Windows desktop app (WebView2) measured separately.
  - Tests for worker failure, cancel, edit, voice and chapter switches, ordering and the final handover in the app.
- **Out of scope:** cache-policy or storage changes, new dependencies or downloads, and WebGPU. The shorter first sentence is a separate question.

## Desktop trial (built; off by default)

- **Setting:** Listen → Playback options → "Prepare with two voice engines" (`radio:parallel-narration`).
  - Shown only when the build is not Android (`offlineAndroid` and `StorySpeech` absent), the page is cross-origin isolated, `hardwareConcurrency` is at least 4, and the pool is loaded.
  - It is separate from progressive narration.
- **When it applies:** in `read()` it is used only for chapters with more than one group whose voices are all bundled.
- **Engines:** two `voice-worker.js` workers are created for the chapter. The second warms up only after the first is ready.
- **Rendering:** `renderOnEngine` uses the same clip cache keys and format as `renderSpeech`.
- **Delivery:** `StoryNarrationPool.runOrdered` delivers groups in order to the same `consume()` step as the one-engine path, which runs the progress update, the parts, the pauses and `groupReady()`.
- **Cancellation:** `stop()` and every new generation abort the pool, which closes the engines.
  - A group result for a stale ticket aborts the run.
  - Both engines are closed when the chapter's run ends.
  - The stall time limit is 5 minutes per group.
- **Fallback:**
  - A retired engine leaves the other to finish the chapter.
  - If both fail, the remaining groups use the unchanged one-engine path (`renderSpeech`), and no rate is stored from that run.
  - An error while handling a group, which is not an engine failure, is reported as before.
- **Start policy:** the progressive start policy gets the effective rate (elapsed time per character). That rate is stored under a separate key, `…-parallel`, so a one-engine run is not seeded with the two-engine speed.
- **Diagnostics:** `parallel`, `parallel-done` (retired, outOfOrder, maxBuffered), `engine-retired`, `parallel-fallback`, and `parallel` in the header.
- **Tests:** `tests/narration-parallel.cjs`, run by `scripts/smoke.cjs`, with stub engines. They cover:
  - Off by default, and not offered below 4 cores.
  - Both engines used, groups handled in order, and the same recording bytes as one engine.
  - Progressive start with an unchanged handover recording.
  - Second engine failing to start, and both engines failing (fallback).
  - Cancel closes the engines with nothing handled afterwards, and a voice change mid-chapter.
  - Mutation checks: removing the abort in `stop()` or the fallback fails these tests.
- **Actual playback:** `scripts/narration-benchmark.cjs --modes on,on+parallel` measures first speech through the app's `<audio>` element and records the recording's SHA-256.

**Actual playback, real engines** (`docs/data/parallel-playback-2026-12-23.jsonl`). Same container, 760 characters, 4 groups, 46.1 s of audio, progressive narration on, 2 interleaved rounds:

| | One engine | Two engines |
|---|---|---|
| First speech, through `<audio>` `playing` (s) | 127.4 / 121.9 | **75.7 / 77.8** |
| Preparation finished (s) | 146.2 / 137.2 | 75.6 / 77.8 |
| Underruns | 0 / 0 | 0 / 0 |
| Peak browser RSS (MiB) | 1,587 / 1,680 | 2,199 / 2,199 |
| Recording SHA-256 | `ea5d03d9…0970` | `ea5d03d9…0970` (identical) |

With two engines this short chapter finished preparing before the policy started early playback, so first speech came at the end of preparation. That was still about 40% sooner than one engine's progressive start.

### Trial fixes after lead review of `f9cc414`

1. **Engine lifecycle.**
   - Each engine is registered as soon as it is created, and every exit closes it.
   - If the second engine cannot be created, the chapter runs on the first. If neither can, it uses the standard path.
   - The second engine warms only after the first has finished warming, even when that failed, and never after a cancel.
   - A failed or timed-out engine is retired and closed immediately, and the event is logged with `reason: start|error|timeout`.
   - The signal is checked again after each engine response, before anything is written to the cache.
   - The time limit per group is a variable (`parallelGroupTimeoutMs`), so the tests use 150 ms.
2. **Clip cache.**
   - Identical lines already rendering on the other engine are awaited, not rendered twice.
   - `cacheSpeech` now subtracts the cost of an entry it replaces before evicting, and never evicts from an empty map. That is a bookkeeping fix: the cache's limit, keys and behaviour for the one-engine path are unchanged.
   - Cache errors never stop narration.
3. **Eligibility.** Offered only in the Windows app (`srWindowsAuthOpen`), or in a browser positively identified as desktop:
   - `userAgentData.mobile === false` and a non-Android platform,
   - or, without `userAgentData`, a Windows, Mac, X11 or ChromeOS user agent that is not mobile and not an iPad with touch.

   Unknown and mobile platforms stay on one engine. The setting label now reads "may prepare faster but uses more memory".
   - `voice-worker.js?pair` caps each engine at 2 threads, so two engines never exceed 4 threads, even where one engine would use 4.
   - No two-engine rate is stored after an engine was retired or the run fell back.

New tests:
- Second engine cannot be created, neither can be created, and first engine fails to warm up.
- Cancel while warming, followed by a working next run.
- A stalled engine times out and is retired while the chapter continues.
- A worker error after partial delivery, then fallback, with an equivalent recording.
- Repeated identical paragraphs over 3 runs: the line renders once, and the cache byte count matches its entries.
- A mixed cached chapter.
- Exclusion of the Android browser, iPad, an unknown platform and the Android app bridge, and a desktop Firefox user agent being offered.
- Every lifecycle test checks that no engine is left open.

Six of these fail on `f9cc414`.


**Targeted playback check of the fixes** (`docs/data/parallel-playback-fixes-2026-12-23.jsonl`, one run each, real engines, same container):

| Mode | First speech | Preparation finished | Underruns | Peak RSS | Recording |
|---|---|---|---|---|---|
| Two engines, progressive on | **65.5 s** | 68.7 s | 0 | 2,067 MiB | `ea5d03d9…0970` (identical) |
| Two engines, progressive off | 57.7 s | 57.7 s | 0 | 2,207 MiB | `ea5d03d9…0970` (identical) |

In this run progressive playback did start before preparation finished: early segments played and the full recording was attached afterwards. In the earlier two runs it did not, and the speed-up shown there was faster preparation only. Run times vary between runs of the same container, so these are examples, not guarantees.

### Pre-adoption findings from lead review of `a56d803`

The approved supervised-trial build stays pinned at `a56d803`, with artifacts 17639205933 and 17638051039. These fixes come after it.

1. **Shared-clip wait.**
   - A render waiting on a clip being prepared by the other engine now races that wait against its own abort.
   - The abort listener is registered before the wait. The signal is checked after every await and before any cache write or return.
   - Retirement is driven by the scheduler's own time-out through the render's signal (`reason: 'timeout'`), so an engine is retired and closed even when its promise ignores the abort. Each engine is retired once.
   - `retired` also takes the scheduler's `stats.retired`, so a degraded run never stores a two-engine rate.
2. **Platform check.** `userAgentData` counts only when `mobile` is false and the platform is explicitly Windows, macOS, Linux or Chrome OS. macOS with touch (iPad desktop mode) is excluded. An empty or unknown platform stays on one engine.
3. **Windows verifier flake.** Not reproduced. The same check passes locally, and the rerun passed. If it happens again, the next step is to report stage, status and narration diagnostics timings in the verifier's error, with no manuscript text.

New tests:
- Shared-clip stall that ignores close: two `timeout` retirements, both engines closed, fallback with an identical recording, and no rate stored.
- Cancel during a shared wait: everything closes, and nothing more is rendered or handled.
- `userAgentData` with an empty platform, an unknown platform, and macOS with touch: not offered. Windows: offered.

The shared-clip test fails on `a56d803`, which recorded no retirement at all. So do the platform tests.
