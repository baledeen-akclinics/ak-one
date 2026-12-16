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

This repository wires three hooks in `.githooks/` (enable once per clone: `git config core.hooksPath .githooks`, Node on `PATH`) to `.claude/scripts/generate-dev-docs.mjs`:

| Hook | Mode | What it does |
| :--- | :--- | :--- |
| `pre-commit` | `--staged` | Checks that any `.claude/development/**/*.md` the author staged is `<= 250` lines. Longer files are split into `-part-N.md` and re-staged. It never generates docs, because the commit message does not exist yet at this point. |
| `post-commit` | `--post-commit` | If the commit has no dev doc, generates **one** doc for the whole commit and amends it into that same commit (`--amend --no-edit --no-verify`, guarded by `AK_DOCS_AMENDING=1`). Skipped for `Merge`, `Revert` and `docs(dev):` commits and during merge, rebase or cherry-pick. |
| `pre-push` | `--verify-push` | Splits any over-long doc, then generates docs for pushed commits that have neither a doc in the commit nor their short SHA in an existing doc. It commits them as `docs(dev): add missing development changelog docs` and stops the push once; push again. |

**Where a commit is filed** (first match wins):
1. `[phase-N/feature]` or `[tooling/feature]` in the message.
2. `Pass X.Y` in the message → `phase-X/pass-X-Y-<harness pass title>/`. The title, modules, feature list and DoD are read from `.claude/harness/harness.md`.
3. `Phase N` in the message, or a branch named `phase-N` → `phase-N/<dominant module>`.
4. Directory-based path rules (majority of changed files). They match whole directory segments such as `/telephony/` or `/presentation/settings/`, never class-name substrings like `Lead` or `Recording`.

**Commit message tips:** put the pass in the subject (`Pass 1.2: lead detail screen`) and add a `Verified: gradlew …` line to the body, which the doc copies into its Verification section.

**Preferred for AI agents:** write the doc by hand (Sections 1–3, the real "why", meaningful diagrams), `git add` it with the code, then commit. The hooks keep a doc that is already in the commit and only check its length. Generated docs are a fallback and say so in their Status line.

**Bypass:** set `AK_SKIP_DEV_DOCS=1` for history surgery. Merge, rebase and cherry-pick are skipped automatically.
