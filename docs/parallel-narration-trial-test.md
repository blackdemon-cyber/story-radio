# Two-engine preparation: desktop trial checklist

**Experimental, off by default, desktop only.** The trial prepares a chapter with two voice engines instead of one. In the 4-core test container this was about 2× faster, with byte-identical audio, using about 0.5 GB more memory. Your laptop may differ. That difference is what this checklist is for.

## Where it is

**Listen → Playback options → "Prepare with two voice engines".**

- The option is shown only on the desktop app or a desktop browser with 4 or more processor cores. It is never shown in the Android app.
- It is separate from "Start listening while the chapter prepares". You can test each one on its own or both together.
- A change applies from the next chapter you prepare.

## What it does not change

- Your chapters, voices, pauses, saved recordings and their storage.
- The recording is byte-identical to the one-engine recording.
- If an engine fails to start, crashes or stalls, the chapter continues on the other engine. If both fail, the chapter continues on the normal one-engine path.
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
