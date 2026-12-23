# Two-engine preparation: desktop trial checklist

**Experimental, off by default, desktop only.** The trial prepares a chapter with two voice engines instead of one. It *may* prepare faster, and it uses more memory. In one 4-core test container, preparation was about 40–50% shorter, with byte-identical audio, using about 0.5 GB more memory. This is not a promise for every computer, and finding out how your laptop behaves is what this checklist is for. Use fictional text.

## Where it is

**Listen → Playback options → "Prepare with two voice engines".**

- The option is shown only in the Windows desktop app, or a browser positively identified as a desktop browser, with 4 or more processor cores. It is never shown in the Android app, in mobile browsers (including iPad), or on an unidentified platform.
- Eligibility is not a free-memory check. Watch memory yourself (step 2).
- It is separate from "Start listening while the chapter prepares". You can test each one on its own or both together.
- A change applies from the next chapter you prepare.

## What it does not change

- Your chapters, voices, pauses, saved recordings and their storage.
- The recording is byte-identical to the one-engine recording.
- If an engine cannot start, crashes or stalls, it is stopped at once and the chapter continues on the other engine. The hint says "Continuing with one voice engine."
- If both fail, the chapter continues on the normal one-engine path, and the hint says "Continuing with the standard voice engine."
- Device voices (Android system voices) always use one engine.

## Checklist

Use the same cold chapter each time: about 700 characters, and a longer one if time allows. Change the text slightly, or pick a different voice, so the chapter is prepared from scratch and not replayed from the saved recording.

1. **Speed.** Prepare with the option off, then on. Note the time from Play to first speech and to "Reading chapter", or to the end of preparation.
2. **Memory and heat.** With the option on, watch Task Manager during preparation: memory of the Story Radio / WebView2 processes, CPU, and whether the fan or heat is noticeably worse. Note whether the laptop is plugged in.
3. **Responsiveness.** During preparation, scroll, open menus and type in another app. Note any lag.
4. **Cancel and change.** During preparation, press Cancel preparation, change the voice, and switch chapters.
   - *Expect:* it stops at once, and no old audio or status appears later.
5. **With progressive narration on.** *Expect:* the same behaviour as before, with listening starting earlier.
6. **End of chapter.** *Expect:* "Chapter finished", then the next chapter starts, as before.

After any failure, open **Copy narration diagnostics** before you reload or close the app, and paste the text into the report.

- It includes `parallel`, `parallel-done` (engines retired, out-of-order groups), `engine-retired` and `parallel-fallback` events.
- It holds no chapter text.

## Turning it off

Untick the option. Nothing else needs to be undone.
