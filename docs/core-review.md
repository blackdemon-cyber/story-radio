# Story Radio core implementation log

8 December 2026. The independent review by Claude used the UI foundation at
0420800. At intake that was still the UI branch tip. Main was 27708b3 and
the security branch was 125fe78. Main lacks several UI-branch modules,
including the story file importer. These findings are branch-specific.

## Reader fixes under review

- B-05. Preserve character ranges when editing within a line. Edits crossing
  speakers keep surviving text with its speaker. Preserve elapsed seconds
  through ordinary edits and voice assignment. Replacing the whole chapter
  or clearing it resets the bookmark. Changes before the bookmark can shift
  the words heard at that time. Highlighting and unassigning lines need UI
  coordination.
- B-21. Convert standalone scene dividers such as *** and --- to a 1.5 second
  pause between spoken groups, including across cast changes.
- B-24. Check the actual recent audio blob. Ignore stale standalone hashes
  from older builds. Store the audio and signature in the same record.
  The initial test simulated an orphan hash, not a physical disk failure.

[Baseline regression run](https://github.com/blackdemon-cyber/story-radio/actions/runs/47982212322)
reproduced all three in Chromium. [Playback verification](https://github.com/blackdemon-cyber/story-radio/actions/runs/47982372508)
passed after the fixes, including real bundled speech. Run scripts/smoke.cjs
through the existing reader-check workflow to repeat the checks.

## Other findings checked against source

- B-01. The Windows static server lacks the isolation headers required by
  voice-worker.js. A separate Windows PR targets the security branch to
  preserve its authentication, PDF and CSP checks. Shared memory availability
  alone cannot establish speed. Compare identical uncached text, hardware,
  voice and power settings before quoting a speedup.
- B-02, B-10 and B-11. The reviewed Android Player uses the default file
  chooser, lacks reader route handling for Back and has no document export
  bridge for blob downloads. Verify with a document provider on Android.
- B-03 and B-23. Existing-ID restore skips collisions. The library operation
  guard is per window. Implement recovery as a copy and cross-window conflict
  tests before destructive replacement or deletion.
- B-04 and P-09. A single replaceable 16 MiB recording and 6 MiB session
  speech cache do not persist long desktop chapters. Android also has opt-in
  offline chunks. Next test bounded, revision-aware passage reuse on reload,
  cancellation and quota exhaustion before progressive playback. Keep device
  voices isolated from automatic reuse because speaker settings can change.
- B-07. Export and import do not share a lossless chapter schema. Test each
  format with literal punctuation, duplicate headings and multiline prose.
- B-17 and B-20. Each input refreshes sentence data and schedules a full
  chapter write. Cover decoding has no local error handler. Profile editing
  and coordinate save feedback with UI before changing write timing.
- B-16 and B-19 require UI verification of failure visibility and compact
  navigation. The reported screen measurements have not been repeated here.

## Integration boundaries

The security branch includes changes for B-12, B-15, B-18, B-25 and P-10.
Preserve its cover validation when integrating reader/player.js. Re-run the
combined suite after merging. Coordinate B-13 notices and B-14 signing with
security. P-02 and P-03 remain release concerns, including publisher identity
and dependency provenance. P-01 requires review of bundled phonemizer and
eSpeak NG terms before wider distribution. Preserve the existing Kokoro,
ONNX, phonemizer, eSpeak NG and document dependency credits and notices.
See [third-party notices](../reader/THIRD-PARTY.txt).

Treat the other P findings as hypotheses or external checks until tested.
Physical Android isolation, thermal limits, background playback, Android
Auto, GPU support and live account behaviour have not been established.
Keep the optional Coqui plan deferred pending licence, resource and
performance review. No extra model or external service is enabled here.

## Import checks and ownership

[B-06, B-08 and B-22 reproduction](https://github.com/blackdemon-cyber/story-radio/actions/runs/47982576286)
showed duplicated EPUB titles, HTML metadata entering the text and lost
Word separators. The importer now excludes title elements inside the inert
template, handles each BR once and reads Word text, tabs and breaks in
document order. B-09 reproduced with the Node story-files test. Numbered
headings accept a suffix after a separator such as a colon or dash. A line
like “Chapter 2 The Road” stays in the prose to avoid silently dropping
ordinary sentences. Existing Markdown heading parsing stays separate.

Run node --test tests/story-files.test.cjs for the five text and archive
tests. See [combined browser checks](https://github.com/blackdemon-cyber/story-radio/actions/runs/47982736540)
and [Windows PR 15](https://github.com/blackdemon-cyber/story-radio/pull/15).
The Windows baseline failed inside WebView2 with shared memory unavailable
[before the header change](https://github.com/blackdemon-cyber/story-radio/actions/runs/47982475027).
The UI branch owns the layout and the security branch owns authentication
and policy. Review these changes on their respective bases before integration.
