#!/usr/bin/env node
/**
 * Development changelog doc generator (skill: .claude/skills/dev-changelog-docs).
 *
 * One document per commit, stored at .claude/development/{phase}/{feature}/{NNN}-{slug}.md, each file <= 250 lines.
 *
 * Modes:
 *   --staged          pre-commit: enforce the 250-line limit on dev docs already staged by the author.
 *   --post-commit     post-commit: if HEAD has no dev doc, generate one and amend it into HEAD.
 *   --verify-push     pre-push: generate docs for pushed commits that have none (e.g. made with --no-verify).
 *   --commit <sha>    print the doc that would be generated for <sha> (writes it to disk).
 *
 * Where a commit goes (first match wins):
 *   1. "[phase-N/feature]" or "[tooling/feature]" in the message.
 *   2. "Pass X.Y" in the message -> phase-X / pass-X-Y-<harness pass title>.
 *   3. "Phase N" in the message, or a branch named phase-N -> phase-N / <dominant module>.
 *   4. Path rules on directory boundaries (majority of changed files).
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const MAX_LINES = 250;
const SPLIT_BODY_TARGET = 225;
const MAX_LISTED_FILES = 70;
const DEV_ROOT = path.join(".claude", "development");
const HARNESS_PATH = path.join(".claude", "harness", "harness.md");
const SKIP_MESSAGE = /^(Merge |Revert |docs\(dev\):)/i;

// ---------------------------------------------------------------- git helpers

function git(args, options = {}) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 20 * 1024 * 1024, ...options }).trimEnd();
}

function gitSafe(args) {
  try {
    return git(args);
  } catch {
    return "";
  }
}

const toPosix = (p) => p.split(path.sep).join("/");

function slugify(text, maxLen = 48) {
  const cleaned = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const text2 = cleaned || "changes";
  if (text2.length <= maxLen) return text2;
  // Cut at the last word boundary so folder names never end mid-word.
  const cut = text2.slice(0, maxLen + 1);
  const boundary = cut.lastIndexOf("-");
  return (boundary > 0 ? cut.slice(0, boundary) : text2.slice(0, maxLen)).replace(/-+$/g, "");
}

const isDevDocPath = (p) => toPosix(p).startsWith(".claude/development/") && p.endsWith(".md");

function parseNameStatus(output) {
  if (!output) return [];
  return output
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(/\t+/);
      return { status: parts[0][0], path: toPosix(parts.length >= 3 ? parts[2] : parts[1]) };
    })
    .filter((f) => f.path && !isDevDocPath(f.path));
}

// ---------------------------------------------------------------- harness lookup

/** Returns { title, modules, features[], dod[] } for "Pass X.Y" from harness.md, or null. */
function readHarnessPass(passId) {
  if (!passId || !fs.existsSync(HARNESS_PATH)) return null;
  const lines = fs.readFileSync(HARNESS_PATH, "utf8").split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(`### Pass ${passId} `));
  if (start < 0) return null;
  const title = lines[start].replace(/^###\s+Pass\s+[\d.]+\s+[—-]\s+/, "").trim();
  const result = { title, modules: "", features: [], dod: [] };
  let inDod = false;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^#{1,3}\s/.test(line) || line.trim() === "---") break;
    if (line.startsWith("**Modules Covered:**")) result.modules = line.replace("**Modules Covered:**", "").trim();
    const feature = line.match(/^####\s+Feature\s+[\d.]+:\s+(.*)$/);
    if (feature) result.features.push(feature[1].trim());
    if (/^####\s+Pass\s+[\d.]+\s+Definition of Done/.test(line)) {
      inDod = true;
      continue;
    }
    if (inDod && line.startsWith("* ")) result.dod.push(line.slice(2).trim());
  }
  return result;
}

// ---------------------------------------------------------------- classification

/** Fallback rules. Patterns match whole directory segments or exact file names, never substrings of class names. */
const PATH_RULES = [
  { re: /(^|\/)(\.claude|\.githooks)\/|(^|\/)(CLAUDE|README)\.md$|(^|\/)\.gitignore$/, phase: "tooling", feature: "repo-tooling" },
  { re: /\/(scheduler|presentation\/scheduler)\//, phase: "phase-3", feature: "auto-call-scheduler" },
  { re: /\/(presence|data\/remote\/ws|presentation\/livestatus)\//, phase: "phase-4", feature: "live-status-presence" },
  { re: /\/(presentation\/disposition|telephony\/recording|data\/worker)\//, phase: "phase-2", feature: "call-logging-recordings" },
  { re: /\/presentation\/performance\//, phase: "phase-5", feature: "performance-kpis" },
  { re: /\/(presentation\/qa|presentation\/diagnostics)\/|(^|\/)scripts\/provision/, phase: "phase-6", feature: "qa-diagnostics-rollout" },
  { re: /\/(presentation\/campaigns|presentation\/leads|telephony)\//, phase: "phase-1", feature: "calling-and-dialer" },
  { re: /\/(presentation\/auth|presentation\/navigation|presentation\/settings|core\/permissions)\//, phase: "phase-0", feature: "auth-navigation-onboarding" },
  { re: /\/(data\/local)\/|(^|\/)app\/schemas\//, phase: "phase-0", feature: "room-database" },
  { re: /\/(core\/network|core\/security|data\/remote)\//, phase: "phase-0", feature: "network-security" },
  { re: /\/(core|di|domain|presentation)\/|\/res\//, phase: "phase-0", feature: "app-foundation" },
  { re: /(^|\/)(build\.gradle\.kts|settings\.gradle\.kts|gradle\.properties|proguard-rules\.pro|AndroidManifest\.xml)$|(^|\/)gradle\//, phase: "phase-0", feature: "build-setup" },
];

function ruleFor(filePath) {
  return PATH_RULES.find((rule) => rule.re.test(filePath)) || { phase: "phase-0", feature: "app-module" };
}

/** Most common value; ties go to the first seen. */
function majority(values) {
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) || 0) + 1);
  let best = values[0];
  for (const [v, n] of counts) if (n > (counts.get(best) || 0)) best = v;
  return best;
}

function classifyCommit(message, branch, files) {
  const bracket = message.match(/\[(phase-\d+|tooling)\/([a-z0-9-]+)\]/i);
  const passMatch = message.match(/\bpass[\s-]*(\d+)\.(\d+)\b/i);
  const passId = passMatch ? `${passMatch[1]}.${passMatch[2]}` : null;
  const harness = readHarnessPass(passId);
  const passLabel = passId ? `Pass ${passId}` : null;

  if (bracket) {
    return { phase: bracket[1].toLowerCase(), feature: bracket[2].toLowerCase(), passLabel, harness };
  }
  if (passId) {
    const titleSlug = harness ? `-${slugify(harness.title, 40)}` : "";
    return {
      phase: `phase-${passMatch[1]}`,
      feature: `pass-${passMatch[1]}-${passMatch[2]}${titleSlug}`,
      passLabel,
      harness,
    };
  }
  const rules = files.map((f) => ruleFor(f.path));
  const allTooling = rules.every((r) => r.phase === "tooling");
  const phaseInMessage = message.match(/\bphase[\s-]+(\d+)\b/i);
  const phaseInBranch = branch.match(/^phase-(\d+)$/i);
  if (!allTooling && (phaseInMessage || phaseInBranch)) {
    const phase = `phase-${(phaseInMessage || phaseInBranch)[1]}`;
    const inPhase = rules.filter((r) => r.phase === phase).map((r) => r.feature);
    const feature = inPhase.length > 0 ? majority(inPhase) : `${phase}-general`;
    return { phase, feature, passLabel: `Phase ${phase.slice(6)}`, harness: null };
  }
  const nonTooling = rules.filter((r) => r.phase !== "tooling");
  const pick = majority((nonTooling.length > 0 ? nonTooling : rules).map((r) => `${r.phase}::${r.feature}`));
  const [phase, feature] = pick.split("::");
  return { phase, feature, passLabel: phase === "tooling" ? "Tooling" : "Unscoped", harness: null };
}

// ---------------------------------------------------------------- content helpers

const AREAS = [
  { name: "Build & configuration", re: /(^|\/)(build\.gradle\.kts|settings\.gradle\.kts|gradle\.properties|proguard-rules\.pro|libs\.versions\.toml)$|(^|\/)gradle\// },
  { name: "Manifest & resources", re: /AndroidManifest\.xml$|\/res\// },
  { name: "Unit & instrumented tests", re: /\/src\/(test|androidTest)\// },
  { name: "Presentation (Compose / ViewModels)", re: /\/presentation\// },
  { name: "Domain (models, use cases, repository contracts)", re: /\/domain\// },
  { name: "Data — local (Room)", re: /\/data\/local\/|(^|\/)app\/schemas\// },
  { name: "Data — remote & repositories", re: /\/data\/(remote|repository)\// },
  { name: "Core (network, security, permissions, design system)", re: /\/core\// },
  { name: "Dependency injection", re: /\/di\// },
  { name: "Telephony & background", re: /\/(telephony|scheduler|presence|worker)\// },
  { name: "Tooling & docs", re: /(^|\/)(\.claude|\.githooks)\/|\.md$/ },
];

const areaOf = (p) => (AREAS.find((a) => a.re.test(p)) || { name: "Other" }).name;

function groupByArea(files) {
  const groups = new Map();
  for (const f of files) {
    const area = areaOf(f.path);
    if (!groups.has(area)) groups.set(area, []);
    groups.get(area).push(f);
  }
  return [...groups.entries()];
}

function footprint(files) {
  const c = { A: 0, M: 0, D: 0, R: 0 };
  for (const f of files) c[f.status] = (c[f.status] || 0) + 1;
  const parts = [["A", "added"], ["M", "modified"], ["D", "deleted"], ["R", "renamed"]]
    .filter(([k]) => c[k])
    .map(([k, label]) => `${c[k]} ${label}`);
  return `${files.length} file(s): ${parts.join(", ")}`;
}

/** New top-level type declarations (not functions or properties). */
function newTypes(diffText) {
  const found = new Set();
  for (const line of diffText.split(/\r?\n/)) {
    if (!line.startsWith("+") || line.startsWith("+++")) continue;
    const m = line.slice(1).match(
      /^(?:@\w+(?:\([^)]*\))?\s+)*(?:(?:public|internal|sealed|data|open|abstract|enum|annotation|value)\s+)*(?:class|interface|object)\s+([A-Z][A-Za-z0-9_]*)/,
    );
    if (m) found.add(m[1]);
  }
  return [...found].slice(0, 20);
}

/** A short snippet only for contract-like files (API interfaces, repository contracts, DAOs). */
function contractSnippet(files, diffGetter) {
  const preferred = files.filter(
    (f) => f.status !== "D" && /\/(data\/remote\/api|domain\/repository|data\/local\/dao)\/[^/]+\.kt$/.test(f.path),
  );
  for (const f of preferred) {
    const added = diffGetter(f.path)
      .split(/\r?\n/)
      .filter((l) => l.startsWith("+") && !l.startsWith("+++"))
      .map((l) => l.slice(1))
      .filter((l) => l.trim() && !/^\s*(import|package)\s/.test(l) && !/^\s*(\/\*\*|\*)/.test(l));
    const start = added.findIndex((l) => /\b(interface|class|object)\s/.test(l));
    if (start >= 0) return { file: f.path, code: added.slice(start, start + 15).join("\n") };
  }
  return null;
}

function flowDiagram(files) {
  const has = (re) => files.some((f) => re.test(f.path));
  const chain = [];
  if (has(/\/presentation\/.*(Screen|Route|Shell|Host|Dialog|Sheet)\.kt$/)) chain.push(['UI', '"Compose screens"']);
  if (has(/ViewModel\.kt$/)) chain.push(['VM', '"ViewModels (StateFlow)"']);
  if (has(/\/domain\//)) chain.push(['DOM', '"Domain use cases & contracts"']);
  if (has(/\/data\/repository\//)) chain.push(['REPO', '"Repositories"']);
  const sinks = [];
  if (has(/\/data\/local\//)) sinks.push(['DB', '"Room database"']);
  if (has(/\/(data\/remote|core\/network)\//)) sinks.push(['NET', '"Retrofit / OkHttp -> CRM API"']);
  if (has(/\/core\/security\//)) sinks.push(['SEC', '"Encrypted session store"']);
  if (has(/\/(telephony|core\/permissions)\//)) sinks.push(['OS', '"Android OS services"']);
  const side = [];
  if (has(/(^|\/)(build\.gradle\.kts|libs\.versions\.toml|proguard-rules\.pro)$/)) side.push(['BUILD', '"Gradle build & R8"']);
  if (has(/\/src\/(test|androidTest)\//)) side.push(['TEST', '"Tests"']);

  const out = ["```mermaid", "flowchart LR"];
  for (const [id, label] of [...chain, ...sinks, ...side]) out.push(`    ${id}[${label}]`);
  for (let i = 0; i < chain.length - 1; i++) out.push(`    ${chain[i][0]} --> ${chain[i + 1][0]}`);
  const last = chain.length > 0 ? chain[chain.length - 1][0] : null;
  for (const [id] of sinks) if (last) out.push(`    ${last} --> ${id}`);
  if (chain.length + sinks.length === 0) {
    out.push(`    CHANGE["Commit"] --> AREA["${areaOf(files[0]?.path || "")}"]`);
  }
  if (side.some(([id]) => id === "TEST") && (chain.length || sinks.length)) {
    out.push(`    TEST -. verifies .-> ${(chain[0] || sinks[0])[0]}`);
  }
  out.push("```");
  return out.join("\n");
}

function verificationLines(body) {
  const lines = body.split(/\r?\n/).filter((l) => /^\s*(verified|verification|tests?|build)\s*:/i.test(l));
  return lines.length > 0 ? lines.map((l) => `- ${l.trim()}`) : ["- Not recorded in the commit message (add a `Verified:` line to capture it)."];
}

function changedFilesSection(files) {
  const out = [];
  for (const [area, list] of groupByArea(files)) {
    out.push(`### ${area} (${list.length})`);
    if (files.length > MAX_LISTED_FILES) {
      const dirs = new Map();
      for (const f of list) {
        const dir = path.posix.dirname(f.path);
        dirs.set(dir, (dirs.get(dir) || 0) + 1);
      }
      for (const [dir, n] of dirs) out.push(`- \`${dir}/\` — ${n} file(s)`);
    } else {
      for (const f of list) out.push(`- \`[${f.status}]\` \`${f.path}\``);
    }
    out.push("");
  }
  return out;
}

function renderDocument({ info, subject, body, branch, commitRef, files, diffGetter }) {
  const diff = files.map((f) => diffGetter(f.path)).join("\n");
  const types = newTypes(diff);
  const snippet = contractSnippet(files, diffGetter);
  const harness = info.harness;
  const lines = [];

  lines.push(`# ${harness ? `${info.passLabel} — ${harness.title}` : subject}`, "");
  lines.push(`- **Phase / Pass:** \`${info.phase}\` — ${info.passLabel}`);
  lines.push(`- **Feature / Module:** \`${info.feature}\``);
  lines.push(`- **Branch:** \`${branch}\``);
  lines.push(`- **Commit:** ${commitRef} — "${subject}"`);
  lines.push(`- **Recorded At:** ${new Date().toISOString()}`);
  lines.push("- **Status:** Auto-generated by the dev-changelog hook. Expand by hand where the summary is thin.", "");

  lines.push("## Description", subject);
  if (body) lines.push("", body);
  lines.push("", `**Footprint:** ${footprint(files)}.`, "");
  lines.push("| Area | Files |", "| :--- | ---: |");
  for (const [area, list] of groupByArea(files)) lines.push(`| ${area} | ${list.length} |`);
  lines.push("");

  lines.push("## Context of Changes Made");
  if (harness) {
    lines.push(`- **Harness section:** \`.claude/harness/harness.md\` → ${info.passLabel} — ${harness.title}.`);
    if (harness.modules) lines.push(`- **Modules covered:** ${harness.modules}`);
    if (harness.features.length) {
      lines.push("- **Features in this pass:**");
      for (const f of harness.features) lines.push(`  - ${f}`);
    }
    if (harness.dod.length) {
      lines.push("- **Definition of Done (from the harness):**");
      for (const d of harness.dod) lines.push(`  - ${d}`);
    }
  } else {
    lines.push(`- Scoped to \`${info.phase}\` / \`${info.feature}\` (see \`.claude/harness/harness.md\`).`);
  }
  if (types.length) lines.push(`- **New types:** ${types.map((t) => `\`${t}\``).join(", ")}`);
  lines.push("");

  lines.push("## Flow Diagram", flowDiagram(files), "");

  if (snippet) {
    lines.push(`## Key Code Snippet (\`${snippet.file}\`)`, "```kotlin", snippet.code, "```", "");
  }

  lines.push("## Verification", ...verificationLines(body), "");
  lines.push("## Changed Files", ...changedFilesSection(files));
  return lines.join("\n");
}

// ---------------------------------------------------------------- writing & splitting

function nextSequence(dirPath) {
  if (!fs.existsSync(dirPath)) return "001";
  const max = fs
    .readdirSync(dirPath)
    .map((n) => n.match(/^(\d{3})-/))
    .filter(Boolean)
    .reduce((m, match) => Math.max(m, Number.parseInt(match[1], 10)), 0);
  return String(max + 1).padStart(3, "0");
}

function splitToFiles(dirPath, baseName, markdown) {
  const raw = markdown.split(/\r?\n/);
  if (raw.length <= MAX_LINES) return [{ filePath: path.join(dirPath, `${baseName}.md`), content: raw.join("\n") + "\n" }];

  const chunks = [];
  let cursor = 0;
  while (cursor < raw.length) {
    let end = Math.min(cursor + SPLIT_BODY_TARGET, raw.length);
    if (end < raw.length) {
      for (let i = end; i > cursor + 120; i--) {
        if (raw[i].startsWith("## ") || raw[i].trim() === "") {
          end = i;
          break;
        }
      }
    }
    chunks.push(raw.slice(cursor, end));
    cursor = end;
    while (cursor < raw.length && raw[cursor].trim() === "") cursor++;
  }
  return chunks.map((chunk, i) => {
    const part = i + 1;
    const name = part === 1 ? `${baseName}.md` : `${baseName}-part-${part}.md`;
    const prev = part === 2 ? `${baseName}.md` : `${baseName}-part-${part - 1}.md`;
    const out = [];
    if (part > 1) out.push(`# ${baseName} (part ${part} of ${chunks.length})`, "", `> Continued from: [${prev}](./${prev})`, "");
    out.push(...chunk);
    if (part < chunks.length) out.push("", `> Continued in: [${baseName}-part-${part + 1}.md](./${baseName}-part-${part + 1}.md)`);
    return { filePath: path.join(dirPath, name), content: out.slice(0, MAX_LINES).join("\n") + "\n" };
  });
}

function enforceLineLimit(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, "utf8");
  if (raw.split(/\r?\n/).length <= MAX_LINES) return [];
  const outputs = splitToFiles(path.dirname(filePath), path.basename(filePath, ".md"), raw);
  for (const o of outputs) fs.writeFileSync(o.filePath, o.content, "utf8");
  return outputs.map((o) => o.filePath);
}

function walkMarkdown(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walkMarkdown(full) : e.name.endsWith(".md") ? [full] : [];
  });
}

/** Writes the doc for one commit and returns the written paths. */
function writeDocForCommit(sha, commitRef) {
  const message = gitSafe(["show", "-s", "--format=%B", sha]).trim();
  if (!message || SKIP_MESSAGE.test(message)) return [];
  const files = parseNameStatus(gitSafe(["diff-tree", "--no-commit-id", "--name-status", "-r", "--root", "-M", sha]));
  if (files.length === 0) return [];

  const [subjectLine, ...rest] = message.split(/\r?\n/);
  const subject = subjectLine.trim();
  const body = rest.join("\n").trim();
  const branch = gitSafe(["rev-parse", "--abbrev-ref", "HEAD"]) || "HEAD";
  const info = classifyCommit(message, branch, files);
  const diffGetter = (p) => gitSafe(["show", "--format=", "--unified=0", sha, "--", p]);

  const dirPath = path.join(DEV_ROOT, info.phase, info.feature);
  fs.mkdirSync(dirPath, { recursive: true });
  const baseName = `${nextSequence(dirPath)}-${slugify(subject)}`;
  const markdown = renderDocument({ info, subject, body, branch, commitRef, files, diffGetter });
  const outputs = splitToFiles(dirPath, baseName, markdown);
  for (const o of outputs) fs.writeFileSync(o.filePath, o.content, "utf8");
  return outputs.map((o) => o.filePath);
}

function commitTouchesDevDocs(sha) {
  return gitSafe(["diff-tree", "--no-commit-id", "--name-only", "-r", "--root", sha])
    .split(/\r?\n/)
    .some((p) => p && isDevDocPath(p));
}

function inProgressOperation() {
  const gitDir = gitSafe(["rev-parse", "--git-dir"]);
  return ["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply"].some((n) =>
    fs.existsSync(path.join(gitDir, n)),
  );
}

// ---------------------------------------------------------------- modes

function runStagedMode() {
  const staged = gitSafe(["diff", "--cached", "--name-only", "--diff-filter=AM"]).split(/\r?\n/).filter((p) => p && isDevDocPath(p));
  const split = staged.flatMap(enforceLineLimit);
  if (split.length > 0) git(["add", "--", ...split]);
}

function runPostCommitMode() {
  if (process.env.AK_DOCS_AMENDING === "1" || inProgressOperation()) return;
  if (commitTouchesDevDocs("HEAD")) return; // the author wrote the doc; pre-commit already checked its length
  const written = writeDocForCommit("HEAD", "this commit");
  if (written.length === 0) return;
  git(["add", "--", ...written]);
  execFileSync("git", ["commit", "--amend", "--no-edit", "--no-verify", "--quiet"], {
    stdio: "inherit",
    env: { ...process.env, AK_DOCS_AMENDING: "1" },
  });
  console.error(`[dev-changelog-docs] Added ${written.map(toPosix).join(", ")} to the commit.`);
}

function runPrePushMode() {
  const generated = walkMarkdown(DEV_ROOT).flatMap(enforceLineLimit);

  const stdin = fs.readFileSync(0, "utf8").trim();
  const commits = new Set();
  for (const line of stdin ? stdin.split(/\r?\n/) : []) {
    const [, localSha, , remoteSha] = line.split(/\s+/);
    if (!localSha || /^0+$/.test(localSha)) continue;
    const range = !remoteSha || /^0+$/.test(remoteSha) ? localSha : `${remoteSha}..${localSha}`;
    for (const c of gitSafe(["rev-list", "--reverse", "--no-merges", range]).split(/\r?\n/).filter(Boolean)) commits.add(c);
  }

  const allDocs = walkMarkdown(DEV_ROOT).map((f) => fs.readFileSync(f, "utf8")).join("\n");
  for (const sha of commits) {
    if (commitTouchesDevDocs(sha)) continue;
    const shortSha = git(["rev-parse", "--short", sha]);
    if (allDocs.includes(shortSha)) continue;
    generated.push(...writeDocForCommit(sha, `\`${shortSha}\``));
  }

  if (generated.length > 0) {
    git(["add", "--", DEV_ROOT]);
    execFileSync("git", ["commit", "--no-verify", "--quiet", "-m", "docs(dev): add missing development changelog docs", "--", DEV_ROOT], {
      stdio: "inherit",
      env: { ...process.env, AK_DOCS_AMENDING: "1" },
    });
    console.error(
      `[dev-changelog-docs] Generated ${generated.length} missing or split doc file(s) and committed them. Run 'git push' again.`,
    );
    process.exit(1);
  }
}

function main() {
  if (process.env.AK_SKIP_DEV_DOCS === "1") return;
  const args = process.argv.slice(2);
  if (args.includes("--staged")) runStagedMode();
  else if (args.includes("--post-commit")) runPostCommitMode();
  else if (args.includes("--verify-push")) runPrePushMode();
  else if (args.includes("--commit")) {
    const sha = args[args.indexOf("--commit") + 1] || "HEAD";
    console.log(writeDocForCommit(sha, `\`${git(["rev-parse", "--short", sha])}\``).map(toPosix).join("\n"));
  } else {
    console.error("Usage: generate-dev-docs.mjs --staged | --post-commit | --verify-push | --commit <sha>");
    process.exit(2);
  }
}

main();
