---
name: dev-changelog-docs
description: Automatically generates and enforces concise feature/module or pass-wise development documentation under .claude/development/{phase-number}/{feature-module}/ on every commit and git push, including title, description, context, minimal necessary code snippet, Mermaid flow diagram, and strict <=250-line file splitting. Use when committing, pushing, or documenting any phase/pass/feature change in ak-one.
---

# Development Changelog & Architecture Documentation Skill

Documents every commit and push by feature/module or Pass under `.claude/development/{phase-number}/{feature-module}/` so the project builds a clean, chronological engineering record aligned with `.claude/harness/harness.md`.

## 1. Storage Layout & Naming

Store all generated documents under:

```text
.claude/development/{phase-number}/{feature-module}/{NNN}-{short-slug}.md
```

- **`{phase-number}`:** Map the commit to the harness phase (`phase-0` through `phase-6`), or `tooling` for repo/CI/skill/doc-only infrastructure outside a numbered phase:
  - `phase-0`: `core/`, `di/`, `DialerApplication`, `DialerDatabase`, `presentation/auth/`, `presentation/navigation/`, `gradle/`, `build.gradle.kts`, `AndroidManifest.xml`, Pass 0.x
  - `phase-1`: `presentation/campaigns/`, `telephony/` (`SimDialerManager`, `CallMonitorService`, `CallLogReader`, `ActiveCallTracker`), `Campaign`, `Lead`, Pass 1.x
  - `phase-2`: `presentation/disposition/`, `telephony/recording/`, `OemRecordingLocator`, `FileStabilityChecker`, `CallLogSyncWorker`, `RecordingUploadWorker`, `CallApi`, Pass 2.x
  - `phase-3`: `scheduler/`, `presentation/scheduler/`, `AutoCallAlarm*`, `SchedulerRuleEngine`, Pass 3.x
  - `phase-4`: `presence/`, `data/remote/ws/`, `DialerWebSocketManager`, `presentation/livestatus/`, `AgentPresence*`, `UserInteractionTracker`, Pass 4.x
  - `phase-5`: `presentation/performance/`, `PerformanceApi`, Pass 5.x
  - `phase-6`: `presentation/settings/`, `RecordingPlayerDialog`, `SettingsHealthScreen`, `proguard-rules.pro`, `scripts/`, `test/`, `androidTest/`, Pass 6.x
  - `tooling`: `.claude/`, `CLAUDE.md`, `README.md`, `.githooks/`, repo configuration
- **`{feature-module}`:** Kebab-case feature, module, or Pass name (e.g., `core-network`, `pass-0-1-database`, `sim-dialer-engine`, `oem-recording-sync`, `auto-call-scheduler`, `agent-presence-ws`, `qa-player-r8`).
- **`{NNN}-{short-slug}.md`:** Zero-padded sequence (`001`, `002`, ...) + concise commit slug so prior commits in the same feature folder are never overwritten.

## 2. Hard 250-Line File Limit (Automatic Splitting)

- **Every `.md` file MUST be `<= 250` lines** (target `<= 240` lines before splitting).
- If content exceeds 250 lines, split cleanly at section or list boundaries into:
  - `{NNN}-{short-slug}.md` (with `> Continued in: [{NNN}-{short-slug}-part-2.md](./{NNN}-{short-slug}-part-2.md)`)
  - `{NNN}-{short-slug}-part-2.md` (with `> Continued from: [{NNN}-{short-slug}.md](./{NNN}-{short-slug}.md)`), `-part-3.md`, etc.

## 3. Required Document Sections

Every document MUST include:
1. **Title (`# ...`)** and **Metadata Block**: Feature/Module name, Phase & Pass, Branch, Commit Subject / Reference, Timestamp, and Status.
2. **Description:** Concise summary of what changed in this commit.
3. **Context of Changes Made:** Why the change was made, how it fits into `.claude/harness/harness.md`, and upstream/downstream module impact.
4. **Flow Diagram:** A `mermaid` diagram (`flowchart LR`, `flowchart TD`, or `sequenceDiagram`) showing the runtime or data flow of the changed feature/module. Always quote labels containing parentheses or brackets and avoid HTML tags.
5. **Key Code Snippet *(only when necessary)*:** Include a short snippet (max ~15 lines) **only** if a non-obvious signature, API contract, state machine transition, or configuration rule is central to understanding the commit. Omit for trivial/docs/resource-only commits.
6. **Relevant Details & Changed Files:** Files added/modified/deleted, permissions/dependencies/build impact, and verification run (`gradlew` tests, lint, etc.).

## 4. Automatic Hook Workflow (Commit & Push)

This repository wires `.githooks/pre-commit` and `.githooks/pre-push` to `.claude/scripts/generate-dev-docs.mjs`:

- **Before committing as an AI agent (preferred):** Author the detailed doc under `.claude/development/{phase-number}/{feature-module}/` following Sections 1–3, verify every file is `<= 250` lines, and `git add` it alongside your code changes before running `git commit`.
- **On every `git commit` (`pre-commit` hook):**
  - If a `.claude/development/.../*.md` file is already staged in the commit, the hook validates the `<= 250`-line limit (auto-splitting if exceeded) and preserves your custom doc.
  - If no `.claude/development/` doc is staged yet, the hook automatically runs `node .claude/scripts/generate-dev-docs.mjs --staged` and `git add`s the generated file(s) directly into that commit.
- **On every `git push` (`pre-push` hook):**
  - Scans all unpushed commits in the push range (`<remote_sha>..HEAD`), verifies that every non-doc commit has corresponding documentation under `.claude/development/` and that all `.claude/development/**/*.md` files are `<= 250` lines.
  - If any commit missed doc generation (e.g., committed with `--no-verify`), `pre-push` generates the missing docs, commits them (`docs(dev): ...`), and exits non-zero once so the updated branch is pushed on re-run.
- **Emergency bypass:** Set `AK_SKIP_DEV_DOCS=1` to skip hook execution when performing history surgery (`merge` / `rebase` / `cherry-pick` already auto-skip).
