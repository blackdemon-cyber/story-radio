# Progressive narration: owner device test (PR #34)

This is a development test, not a release. Use fictional test text, and do not enter account
credentials. The feature is off by default: turn it on in **Listen → Playback options → "Start
listening while the chapter prepares"**. To compare, turn it off and repeat the test.

Record on each report:
- the build commit (`COMMIT.txt` in the preview, or the workflow run's commit);
- the device, its OS version and the browser or app;
- the chapter length and the voice;
- the result of each step, with exact messages or screenshots.

## Packages (all built from the reviewed branch, by existing workflows, by manual run)

| Platform | Package | How to run |
|---|---|---|
| Windows (browser) | `story-radio-writing-guest-preview` from "Build local Writing Studio guest preview" | Follow `README.md` in the package. Extract it all and run `Start-Story-Radio.cmd` (needs Python 3). The page opens at `http://127.0.0.1:18731/`. |
| Windows (desktop app) | `desktop-windows-2022` from "Verify desktop app packages" | An unsigned development installer. Windows SmartScreen may warn. It uses the app's own storage, so keep test books separate from real ones. |
| Android (browser) | The same guest preview, run on a computer | Enable USB debugging, connect the phone and run `adb reverse tcp:18731 tcp:18731`. Then open `http://127.0.0.1:18731/` in Chrome on the phone. The page must be on `localhost` or `127.0.0.1` for the voice engine's isolation; a LAN address will not work. |
| Android (app) | Not available yet | No existing workflow publishes a debug APK. Building one needs a workflow change, proposed separately (see #31). Native Android background preparation and lock-screen controls stay unverified until then. |

## Checklist

Do each step with the setting **on**. Do steps 1, 2 and 8 with it **off** too.

1. **Cold chapter.** Use a chapter of about 700 characters, and also a long chapter of 5,000 characters or more if time allows. Tap Play.
   - *Expect:* "Preparing…", then speech starts before preparation finishes, or "Buffering" pauses that resume by themselves.
   - Note the time to first speech, the number of buffering pauses, and whether the end of the chapter plays.
2. **Cached chapter.** Play the same unchanged chapter again.
   - *Expect:* it starts from the stored recording at once, with no buffering. This is unchanged behaviour.
3. **Speed.** Set 1.5× or 2× before Play, and change it during playback.
   - *Expect:* the speed holds across buffering pauses and the handover to the full chapter.
4. **Seek.** During preparation, use Back 15s and Forward 15s, and Forward again past the prepared audio.
   - *Expect:* past the prepared audio, the old speech stops at once and "Buffering" shows. Speech then resumes at the requested place, with no repeated or skipped sentences.
5. **Pause.** Pause during playback, during "Buffering", and just as preparation finishes.
   - *Expect:* it stays paused and resumes only on Play, and the saved position is correct.
6. **Voice preview.** During progressive playback, preview a voice.
   - *Expect:* the chapter pauses and does not resume by itself after the preview.
   - Also start a preview while a chapter is still preparing. *Expect:* the chapter does not start early, and shows "Tap Play after your preview" when it is ready.
7. **Cancel and change.** During preparation, change the voice, edit the text and switch chapters.
   - *Expect:* playback stops, and no audio or status from the old chapter appears later.
8. **Background and lock.** Start progressive playback, then switch apps or lock the screen for 1–2 minutes.
   - *Expect (browser):* playback may continue, but preparation may slow or stop in a background tab. Report what happens.
   - *Expect (desktop app):* report whether preparation and playback continue.
9. **Native media controls.**
   - Use the audio element's own controls, keyboard media keys (Windows), and lock-screen or notification controls (Android browser).
   - *Expect:* pause and play there act as your choice. A pause from them is never undone by preparation or the handover.
10. **Final handover and chapter end.**
    - Listen through the moment preparation completes. *Expect:* continuous speech, with no jump back or repeat.
    - Let the chapter finish. *Expect:* "Chapter finished" once, then the next chapter starts if it has text.
    - Pause near the end, seek past the end, then press Play. *Expect:* no advance until you press Play.

## Known limitations of this experimental version

- **Timeline:** while the chapter prepares, the audio element's timeline, and the OS or notification media position, show the current segment (up to 60 s), not the whole chapter. Seeking with them stays within that segment. The app's Back/Forward buttons and the saved position use the chapter position.
- **Browser background:** browsers can throttle or suspend background tabs, so preparation can stall while the screen is locked. Native Android background preparation is not covered by the browser preview.
- **Device voices** (Android system voices) always use the full-chapter path.
- **No promise of uninterrupted playback:** on slower devices the player waits for more audio before it starts. No duration or ETA is shown for unprepared audio.
- **Caching is unchanged:** long chapters over the 16 MiB recording cap are not stored for replay (see #33).
