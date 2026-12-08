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
