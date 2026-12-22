# Progressive narration (experimental)

Status: experimental, **off by default** (Issue #26). Turn it on in Listen → Playback options:
"Start listening while the chapter prepares".

## What it does

With the setting on, a chapter can start playing before every spoken group has been generated.
Prepared groups play through the existing `<audio>` element in bounded segments (at most 60 seconds
or 20 groups each). When generation finishes, playback hands over to the full-chapter recording at
the same chapter position.

The full-chapter path is unchanged. It is used when:

- the setting is off;
- the chapter uses a device (`android:`) voice;
- playback never started before generation finished;
- a stored recording already matches the chapter.

## Invariants

- The chapter plan (`spokenGroups`) and the final WAV are unchanged and byte-identical to the
  full-chapter path. The `recent` recording cache keeps its 16 MiB cap and semantics; caching
  changes are tracked in #33.
- Chapter time is the position in the final WAV (segment start + element time), so saved positions
  stay compatible.
- Every asynchronous segment load and the final handover check the generation ticket and a per-load
  token, so stale events after stop, edit, voice change or a newer seek do nothing.
- An explicit pause is kept across new audio, fallback and the handover. Rejected autoplay shows
  "Tap Play to start listening." and is never reported as playing.
- If a segment cannot be opened, playback waits for the full recording and continues from the same
  position (it does not restart from 0).
- Playback rate is applied to every segment and to the full recording.
- A pause from outside the controller is an explicit pause. This includes the audio controls, media
  keys, an OS interruption and a voice preview. The controller's own pauses (loading, buffering,
  fallback and segment end) are not. A preview started while a chapter prepares prevents an early
  start, as on the full-chapter path.
- A seek past prepared audio stops the current segment at once and resumes exactly at the target.
- A pause or seek made while the full recording loads is applied once it is ready.
- Only a natural end, where the last segment plays to the end of the chapter with no later seek,
  finishes the chapter at the handover. It advances only if playback is still wanted. A requested
  position, even past the end, is clamped like the full-chapter path and keeps the latest pause, so a
  paused seek past the end never advances.
- The chapter-end handler runs once per play-through of the current generation's recording.
- One cancellable metadata wait is shared by segment loads and the full-recording load. A newer load,
  `stop()` or a new generation cancels it, so a stale handover releases its segment URL and cannot
  change the next generation.
- The audio element's own timeline shows the current segment. Seeking on it stays within that
  segment, and the saved position is still the chapter position.

## Start policy

Playback starts (or resumes after buffering) when the prepared audio, at the current speed, is
expected to outlast both the next group and the rest of the chapter's generation at the measured
rate. A margin of ×1.25 applies to a rate measured in this run and ×1.6 to a stored rate from an
earlier run, plus 2 seconds. Without any measured rate the player waits. The policy never promises
uninterrupted playback: when generation falls behind, the player shows "Buffering" and resumes when
the next audio is ready.

On a device that prepares speech slower than it plays (measured: 3–4× slower on a 4-vCPU test
machine), the rest of the chapter always outlasts the prepared audio until close to the end, so
playback starts near the end of preparation. A short chapter may start only once it is fully
prepared. The hint then says so, and the Play button keeps reading "Cancel preparation": a press
cancels. Long chapters still start well before the end (532 s of audio: first speech at 727 s
instead of 1,292 s).

Testers can copy a local diagnostics log (Listen → Playback options → Copy narration diagnostics).
It holds event names, counts, timings, settings and the reason for each stop, never chapter text,
titles, names or account data, and stays in memory in that window.

The `sr-narration-state` event (`playing`, `buffering`, `paused`, `ready`, `stopped`) reports
`chapterTime` and `preparedSeconds`. `estimatedTotalSeconds` is always `null`: the player does not
show a duration it has not measured.

## Tests and benchmark

- `tests/narration-progressive.test.cjs`: segment layout and the start policy.
- `tests/narration-progressive.cjs`: browser tests that run with a deterministic stub speech
  engine. They are part of `scripts/smoke.cjs`.
- `scripts/narration-benchmark.cjs`: a manual benchmark that uses the real voice engine. It is not
  run in CI. See the script header for usage.

Physical device verification is still required before this setting can be enabled by default.
