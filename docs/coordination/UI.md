# UI & App Design

Updated 8 December 2026 (Australia/Melbourne). Workstream: `story-radio-ui-foundation`. Reviewed UI baseline: `042080027a0336891122273ce7597a8beddd6b18`. Scope: visual design, navigation, accessibility and UX; authentication/security ownership now belongs to Backend & Security, narration/performance/platform integration to Core.

## Completed milestones and evidence

| Milestone | Files / commits | Verification and limits |
| --- | --- | --- |
| Figma prototype and responsive foundation | docs/story-radio-prototype-routes.json (ee5f785); reader/ui-foundation.js (891c4c5), reader/index.html, reader/reader.css | Prototype route inventory recorded 74 active screens; not all controls implemented in production. |
| Writing Studio | reader/writing-order.js (1581958), reader/story-files.js, reader/story-file-ui.js (042fc67), reader/story-exports.js (fd5f168), tests/story-files.test.cjs, tests/story-exports.test.cjs | Import/export and actual PDF generation checks passed in [47617292456](https://github.com/blackdemon-cyber/story-radio/actions/runs/47617292456). Native file handling and full document fidelity remain open. |
| Navigation and voice library | reader/navigation.js (a459567), reader/index.html, reader/accessibility.js, reader/reader.css, tests/navigation.browser.cjs | Nine local routes; local Discover, voice selection, Back and guest/account route. Save indicator initially failed (47622746599); corrected in 291ad4b; [47624475474](https://github.com/blackdemon-cyber/story-radio/actions/runs/47624475474) passed Chromium desktop/tablet/mobile. |
| Save recovery and library protection | reader/metadata-recovery.js (354ebe9), reader/player.js, reader/transfer.js, reader/story-file-ui.js, tests/metadata-recovery.test.cjs | [47624593752](https://github.com/blackdemon-cyber/story-radio/actions/runs/47624593752) passed, including import locking. Native close recovery and multi-window conflicts remain open. |
| Desktop layout and attribution | 4a589a3, 0420800; reader/index.html, reader/reader.css, Android Player.java, tests/navigation.browser.cjs; cd8cafb credits and optional Coqui plan | [UI checks](https://github.com/blackdemon-cyber/story-radio/actions/runs/47801560171) and [Android background preparation](https://github.com/blackdemon-cyber/story-radio/actions/runs/47801560178) succeeded on 0420800. These do not constitute physical-device visual or legal-compliance sign-off. |

## Handoffs and dependencies

- Existing account UI and earlier Supabase configuration on the UI baseline are historical work, not authorisation for new backend changes from this workstream. Backend & Security owns live auth, session storage, RLS, Google sign-in, consent, deletion and privacy. Preserve guest mode and do not expose secrets; account creation, recovery and live OAuth must not be marked verified without evidence.
- [PR #16](https://github.com/blackdemon-cyber/story-radio/pull/16) targets UI and modifies player/import/tests. Review before integration; retain B-15 cover validation from security and existing UI controls. Core reports its own passing tests; no merge by UI.
- [Draft PR #19](https://github.com/blackdemon-cyber/story-radio/pull/19) requests UI review of footer navigation and voice assignment behaviour. Its integration tests are Core evidence, not independent UI approval. Preserve creator links, accessible legal notices and current authentication integration.
- Review register assigns UI B-16, B-19, O-02, P-08 presentation and B-13 notice presentation. Verify Claude's findings against current source and reproduce before marking resolved. Full review text and precise reproduction steps should be consulted before fixes.
- [PR #13](https://github.com/blackdemon-cyber/story-radio/pull/13) local-first preparation explanation and [PR #14](https://github.com/blackdemon-cyber/story-radio/pull/14) voice creator credits await coordination. Keep costs optional and explicit; no paid cloud service without owner approval. Performance targets belong to Core and must be benchmarked rather than claimed as achieved.

## Next steps and limitations

1. Review UI-specific findings and PR #19 footer/assignment flows; check accessible focus and keyboard, visible state, small-screen overflow and real native navigation.
2. Coordinate overlapping player, navigation, launcher and authentication files through PRs. Avoid duplicate fixes.
3. Verify physical Android/Windows/macOS/Linux behaviour and compare actual layouts to approved Figma designs. Full UI parity, live account flows, native file export and end-to-end accessibility are not verified.
4. Record milestone evidence here; shared coordination rules, integration and review index changes go through PRs. Core coordinates release; owner retains approval. No release or merge requested.

Protocol: inspect current branch heads, PRs, relevant docs and overlapping files before every development task; maintain this record after milestones with dates, commits, tests, failures, limitations and dependencies. No unverified completion claims.

## Owner-approved design direction — 8 December 2026

- Home: clean, minimal, premium dashboard; lavender surfaces and strong typography, continue listening and useful shortcuts.
- Bookshelf: visual cover grid/list, search and sorting; avoid clutter.
- Writing Studio: spacious editor and chapter tools, character/dialogue assignments, word counts and affordable writing tools. Optional AI assistant integrations (ChatGPT and other providers) are a requested future feature, not implemented; require Core/Security coordination for explicit consent, credentials, costs and privacy. No automatic story uploads.
- Player: owner rejects earlier reference palette but likes aspects of the layout. Use Home's pearl/lavender/royal purple/midnight tokens; retain functional playback controls and preparation feedback. First pass restyles the existing dock, not a complete redesign.
- Voice Library: dark voice artwork/panels with adjacent names and clear descriptions, preview and creator credits. No invented voice characteristics.
- Settings: clean grouped categories, persistent light/dark/system appearance preference, accessibility and acknowledgements.
- Mobile: compact bottom navigation and More menu, preserve mature design; keep high accessibility text usable. Review notification presentation with Core (native delivery belongs to Core).
- Premium design across all screens: generous space, readable hierarchy, coherent components, purposeful motion with reduced-motion support, no decorative clutter.
- Follow existing milestone order; review PR #19 without merging.

### UI increment 1
Implemented in this change: responsive bottom navigation with More disclosure and Escape handling, local theme choice, first-pass player palette, and browser regression assertions. New icons are simple original inline paths, no third-party dependency. No audio engine, auth, or release change. Browser CI and physical-device checks are outstanding. Theme preference is local, not included in bookshelf backup. Core integration must reconcile reader/index.html and tests/navigation.browser.cjs with PR #19. Full dashboard, bookshelf, editor, voice card and settings redesigns remain pending.

### Verification follow-up — 8 December 2026
- On 39510b3, [UI development checks](https://github.com/blackdemon-cyber/story-radio/actions/runs/48039423416) passed, including Chromium viewport tests for compact navigation, dark theme persistence, system-light selection and contrast precedence.
- [Chapter playback smoke run](https://github.com/blackdemon-cyber/story-radio/actions/runs/48039423530) failed before playback because its old navigation helper tried to click hidden Settings on a 390px viewport. This follow-up updates that helper to open More when needed; no narration code changed. Also aligns mobile light tokens and primary button contrast with desktop. Fresh CI required; physical device sign-off outstanding.
- Owner approved revised player concept: shared lavender/midnight palette, central play/pause, 15-second skip, timeline, speed, sleep timer, chapters, read-along and offline state. Concept approval is not implementation or playback verification. Core owns functional dependencies. Next visual milestone: Home dashboard after verification; keep approved bookshelf, editor, voice and settings direction.

### UI increment 2 — Home dashboard and verification — 8 December 2026
- On b3e241c, [UI checks](https://github.com/blackdemon-cyber/story-radio/actions/runs/48048386105) passed; [playback smoke](https://github.com/blackdemon-cyber/story-radio/actions/runs/48048386397) failed at hidden legacy Edit tab, after clearing the previous Settings failure. Replaced remaining mobile smoke tab clicks with actual primary navigation. No narration code changed.
- Home visual increment: shared theme hero eyebrow, four functional quick-action cards, real local bookshelf count and up to four existing book shortcuts (selected story first), keyboard-accessible buttons, safe text-only labels and responsive layouts. No fake progress, cover assets or recent-history claims. Existing resume action is retained. Tests cover the cards and opening a saved story; CI outstanding.
- Remaining dashboard work: real recent activity, artwork thumbnails and accurate progress require Core data contracts. Placeholder book marks deliberately avoid rendering imported cover URLs. Full visual and physical-device QA pending.
- Next milestone: visual Bookshelf after reviewing fresh CI. PRs #16 and #19 overlap reader markup/tests and must reconcile; no merge or release in this change.

### Preview handoff — 8 December 2026
- UI commit df768da passed [UI development checks](https://github.com/blackdemon-cyber/story-radio/actions/runs/48048994455) and [chapter playback](https://github.com/blackdemon-cyber/story-radio/actions/runs/48048994562). Neither run produced installable artifacts. Public release remains v1.11.0 and lacks this redesign.
- Owner requested continuation toward a private preview. Core should integrate the UI increment with its tested recovery and security work before packaging; the branches diverge from 0420800. Preserve native auth, CSP, validated covers, backup-copy recovery and all creator credits. Reconcile shared index/navigation/smoke/browser tests rather than replacing files wholesale.
- Preview acceptance: Windows and Android first (user devices), then macOS/Linux as feasible. Require distinct preview identity and storage/profile or documented safe isolation, no stable auto-update channel or production account access for an unverified preview, clear preview labeling, no public release, no signing secrets in logs. Verify install/launch, fresh and existing preview data, local library, theme persistence, menu, resume and actual offline playback. Use disposable sample books only until data isolation is demonstrated. Report exact build commit, artifact links, signing status, checksums, tests, and limitations. Do not ask owner to bypass OS warnings. Core owns packaging and Security reviews identity/trust and current dependencies. Physical-device testing remains outstanding.

### UI increment 3 — Visual bookshelf — 8 December 2026
- Owner clarified that active work should continue along design milestones rather than preview packaging. PR #22 remains a handoff for Core, not a UI release.
- Added real local bookshelf cards, responsive grid and list views, persistent layout choice, title search (accent-insensitive), alphabetical sorting, selected-first ordering, incremental paging, direct Listen/Edit, and title fallback covers. Existing selection and import controls are preserved for compatibility. Actual cover metadata is read lazily in bounded visible batches and only allowlisted base64 PNG/JPEG/WebP URLs are accepted by the new image renderer; no remote artwork, new dependencies or changes to legacy cover/security code. Security review of the new display path remains necessary.
- Added browser assertions for search, empty results, sorting, card navigation and persisted list mode. CI/physical QA pending. Favourites, collections, progress, recent activity, deletion and recovery depend on Core data/transaction APIs; not represented by dummy controls. Next visual milestone: Writing Studio.

### UI increment 4 — Writing Studio — 9 December 2026
- Bookshelf commit b9f9734 passed [UI checks](https://github.com/blackdemon-cyber/story-radio/actions/runs/48050013678) and [chapter playback](https://github.com/blackdemon-cyber/story-radio/actions/runs/48050013725).
- Owner approved the second Writing Studio concept: dark-purple top header, light lavender manuscript sidebar and assistance sidebar, white central editor, modern readable sans-serif, no fantasy background or excessive decoration. Dark mode uses existing midnight tokens. Keep this direction across responsive layouts.
- Implemented the first three-pane studio increment with a full-width desktop navigation layout, real chapter buttons, chapter controls, collapsible tools, readable manuscript page, per-device font/size choices, opt-in device spellcheck, chapter word target and live progress, focus mode, previous-draft restore and existing exports/voice assignments. At narrow widths editor is first and side panels are stacked/collapsible. No storage schema or narration engine change.
- Existing plain-text editor retained deliberately; rich formatting, full revision history, notes/story bible, daily goal history, find/replace, Grammarly or offline grammar providers, and AI assistant APIs remain unimplemented. Device spelling support/privacy depends on the platform/browser; default off. No paid or external service was added. Plugin panel describes planned features without simulating connection or advice.
- Added browser assertions for chapter navigation, focus, word goal and persisted editor preference. New CI and physical-device visual QA pending. Coordinate overlapping index and tests in PR #22. Next milestone: approved audiobook player after verification.

### UI increment 5 — Audiobook player — 10 December 2026
- Writing Studio a7bc5e3 passed [UI checks](https://github.com/blackdemon-cyber/story-radio/actions/runs/48184767972) and [chapter playback](https://github.com/blackdemon-cyber/story-radio/actions/runs/48184768055).
- Owner approved continuation in order: player, Voice Studio, Settings, assistant/plugins, motion and polish. Added player artwork and title/chapter/narrator metadata sourced from the current selected book (not Home's last-played book), safe allowlisted local cover image, circular primary transport, native audio timeline, actual preparation/saved-position status and existing speed, volume, chapter picker and read-along. No fabricated duration, download state or offline badge. Sleep timer, background and caching remain Core functionality; no playback engine changes. Keep native timeline for accessibility and compatibility. Added browser assertions for selected title/chapter/narrator and responsive controls. New CI and physical QA pending.
