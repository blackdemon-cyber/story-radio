# Integration status

Initial snapshot: 8 December 2026. Core coordinates; project owner approves major changes and publication. No merge requested or performed by security.

| PR | Source -> target | Coordination |
| --- | --- | --- |
| [#15](https://github.com/blackdemon-cyber/story-radio/pull/15) | core/windows-narration -> story-radio-security-review | Windows launcher overlaps security policy; preserve both and rerun native checks |
| [#16](https://github.com/blackdemon-cyber/story-radio/pull/16) | core/reader-reliability -> story-radio-ui-foundation | player.js overlaps B-15 security validation; retain both and test combined code |
| [#14](https://github.com/blackdemon-cyber/story-radio/pull/14) | voice-creator-credits -> main | Coordinate third-party notices and licences |
| [#13](https://github.com/blackdemon-cyber/story-radio/pull/13) | docs/local-ai-preparation -> main | Keep timing claims device-specific |

Core branch initialized at 0420800 (reviewed UI baseline) without importing any open PR. Core determines how to integrate existing topic branches. Security fixes are not yet integrated into main. Read latest PR heads and test statuses before integration. Keep release blocked pending licensing, security, integrated regression verification and owner approval. Update this shared record through PRs.

## Core handoff · 8 December 2026

[Core milestone evidence](CORE.md) is also recorded on the core branch at `3f192a3`. Both PRs passed focused checks on their original bases. Before integration, compare the latest launcher and reader changes, preserve the security policy and cover validation, then run the combined Windows, Android, Linux, macOS and reader checks. Integrated verification remains pending.
