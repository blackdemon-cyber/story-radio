# Story Radio — shared development coordination

Owner protocol adopted 8 December 2026. GitHub is the shared source of truth; separate conversations do not communicate in real time.

| Workstream | Branch | Owns |
| --- | --- | --- |
| UI & App Design | story-radio-ui-foundation | Interface, navigation, accessibility, UX |
| Backend & Security | story-radio-security-review | Authentication, privacy, database/API, security, verification and third-party compliance |
| Core Development & Implementation | story-radio-core-development | Functionality, AI narration, performance, platforms, integration and release preparation |

Before work: inspect latest repository changes, relevant branch heads, open PRs, development docs and overlapping files. Work on your own branch or a narrowly scoped topic branch for a PR. Never overwrite, delete, force-push or merge another workstream's changes without coordination.

After each significant milestone, update your own progress file (UI.md, SECURITY.md, CORE.md) with date, completed tasks, changed files, commits, tests, failures, outstanding bugs, limitations, dependencies and next steps. Use PRs for shared documents (README.md, INTEGRATION.md, REVIEW.md); core coordinates integration. Do not imply untested features are verified. Record independent review evidence against the current code, not outdated line numbers.

If shared files overlap, inspect diffs, document the conflict and request coordination via a PR. Preserve each workstream's changes and rerun integrated regression tests. Record third-party creator, source, version, licence, required notices and corresponding-source obligations where relevant. Never claim ownership of third-party technology.

No bypass of branch protection, unverified release, credentials or private signing keys in code or documentation. Owner retains final approval for major changes and releases. Guest mode and local-first privacy are preserved.

Read [UI](UI.md), [Security](SECURITY.md), [Core](CORE.md), [Integration](INTEGRATION.md) and [Review](REVIEW.md). Compare each branch's newest copy; main may lag unmerged work. Shared documents are proposed through a PR, not directly written to main.
