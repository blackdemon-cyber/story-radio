# Story Radio — Writing Studio guest preview
This is a development build, not a release. It runs only on your computer and uses a separate local browser storage origin (127.0.0.1:18731); installed Story Radio books and accounts are not migrated. Use fictional test text. Do not enter account credentials. Account scripts are excluded and remote service connections are blocked in this preview. The underlying application remains a native desktop/mobile project; this is a temporary browser test harness, not a public website.

## Windows
1. Download and extract the entire GitHub Actions artifact. Do not run from inside the ZIP.
2. Install Python 3 from python.org if needed, with the Windows Python launcher.
3. Double-click Start-Story-Radio.cmd; your default browser opens the local page. Leave the command window open while testing.
4. If the browser does not open, visit http://127.0.0.1:18731/ while the server is running. If the port is busy, close the previous preview. Do not change the port if you want to keep preview data.
5. On macOS or Linux, run python3 Start-Story-Radio.py from the extracted folder.

## Owner acceptance checklist
- Create a test book, add two chapters, write text and wait for “Saved on this device.” Reload and check both chapters.
- Save a manual version, edit the chapter, reload, preview the version and restore it. Confirm the replaced draft is still available.
- Try exact find/replace, a word goal, focus mode and Escape.
- Open the same chapter in two tabs in the same browser profile. Save in tab A, then edit the stale draft in tab B. The newer saved text must not be overwritten. Reload tab B, review the recovery copy and recover as a separate book.
- Try local narration with the six bundled voices. Report browser, Windows version, test name and result, with screenshots or exact errors (no credentials).
- Export important manuscripts separately. Local version history is bounded and not yet included in portable bookshelf backups. The recovery journal is best-effort and cannot guarantee recovery after power loss, disk failure, browser storage eviction or quota exhaustion.

## Scope decision (owner, 21 December 2026)
Prioritize Writing Studio, UI integration, voice features, and a usable local preview. Owner reports that the Windows recovery preview and live recovery email test worked on their device. Exact build, test date and negative-case results have not been independently verified; earlier automated failure remains recorded. Pause account/security feature work until the non-account preview is ready. No changes to authentication, Supabase, production releases or installed application data are authorized by this preview.

## Owner preview feedback — 21 December 2026
Tested build 9533de2. Owner confirmed two chapters survived closing and reopening; find/replace, focus mode, and chosen-voice narration worked. Book creation works from Library but lacks a direct Writing Studio action. Goal entry and progress are confusing (reported 200/2000 becoming 200000; progress seemed to move with spaces). Version history not yet tested by owner. Narration preparation felt slow, without measured timing or device specs. Do not mark these as independently reproduced or claim measured performance improvements. Follow-up adds direct New Book, explicit Set goal with validated numeric text, decimal progress and remaining words beside the editor, a Version history shortcut and regression coverage. No account/security change.

## Tutorial follow-up
Owner reported chapter version restoration did not work and requested an optional first-visit tutorial. Exact failure not reproduced. The walkthrough uses an inline welcome prompt, persistent local skip/seen choice, reopen button and accessible dialog. Practice goal, version and replace exercises are isolated in memory, not actual manuscript changes. Actual version selection tracks the snapshot rather than the list position; save selects newest, readiness and count are visible, and restore requires an explicit inline confirmation with cancellation. Automated tests exercise actual restore and tutorial practice/skip/reopen; physical owner retest pending.

## Version retention and recovery safety follow-up (Claude, #31)
Manual versions and versions saved by earlier builds (labelled “Earlier version”) are no longer evicted by automatic checkpoints; only the writer deletes them, with Delete selected version. Up to 20 kept versions and 12 automatic checkpoints share the 4 MiB budget per chapter; a refused manual version says why, and the chapter text is still saved. If storage is full when a version would be added, the chapter text is saved without it. Interrupted-draft recovery uses browser Web Locks: each window holds a lock for its recovery copies, and drafts still open in another window are not offered for recovery or discard. Removal fails closed. A recovery copy is discarded, or removed after recovery, only when Web Locks show its window has closed, no recent activity is recorded and the copy is unchanged; the removal holds that window's lock while it checks and removes. Where Web Locks are unavailable or ownership cannot be confirmed (for example a suspended tab), recovery creates a separate book and keeps the recovery copy; such copies cannot be discarded in the app, and clearing site data is the only way to remove them. A copy whose chapter text matches the saved chapter is labelled, but that is not proof every part of it is backed up. One window at a time recovers a given copy. Owner retest of version history is still required.
