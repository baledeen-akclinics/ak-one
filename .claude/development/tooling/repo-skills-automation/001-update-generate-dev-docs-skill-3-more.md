# Update generate-dev-docs, SKILL (+3 more)

- **Phase / Pass:** `tooling` (Tooling)
- **Feature / Module:** `repo-skills-automation`
- **Branch:** `main`
- **Commit Ref:** `staged (main)`
- **Recorded At:** 2026-12-15T12:39:45.695Z

## Description
Update generate-dev-docs, SKILL (+3 more)

## Context of Changes Made
- **Harness Alignment:** Scoped to `tooling` / `repo-skills-automation` per `.claude/harness/harness.md`.
- **Change Footprint:** 5 file(s) (4 added, 1 modified).

## Flow Diagram
```mermaid
flowchart LR
    A["Developer / Agent Commit"] --> B["Git Hook (commit-msg / pre-push)"]
    B --> C["Doc Generator (.claude/scripts)"]
    C --> D[".claude/development/tooling/repo-skills-automation"]
```

## Key Code Snippet (`.claude/scripts/generate-dev-docs.mjs`)
```javascript
function git(args, options = {}) {
  return execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
    ...options,
  }).trimEnd();
}
function gitSafe(args) {
  try {
    return git(args);
  } catch {
    return "";
```

## Changed Files
- `[A]` `.claude/scripts/generate-dev-docs.mjs`
- `[A]` `.claude/skills/dev-changelog-docs/SKILL.md`
- `[A]` `.githooks/pre-commit`
- `[A]` `.githooks/pre-push`
- `[M]` `CLAUDE.md`
