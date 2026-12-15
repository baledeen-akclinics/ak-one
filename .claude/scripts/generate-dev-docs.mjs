#!/usr/bin/env node
/**
 * Automatic feature/module & pass-wise development changelog doc generator.
 * - Stores docs under: .claude/development/{phase-number}/{feature-module}/{NNN}-{slug}.md
 * - Enforces hard <= 250 lines per file (splits into -part-2.md, -part-3.md, ... when exceeded).
 * - Invoked by .githooks/commit-msg (on every commit) and .githooks/pre-push (on every push).
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const MAX_LINES = 250;
const SPLIT_BODY_TARGET = 225;
const DEV_ROOT = path.join(".claude", "development");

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
  }
}

function toPosix(p) {
  return p.split(path.sep).join("/");
}

function slugify(text, maxLen = 48) {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return (cleaned || "changes").slice(0, maxLen).replace(/-+$/g, "");
}

function parseExplicitPhaseTag(message) {
  // Supports e.g. "[phase-2/recording-sync]" or "Pass 1.3" or "Phase 4"
  const bracket = message.match(/\[(phase-\d+|tooling)\/([a-z0-9-]+)\]/i);
  if (bracket) {
    return { phase: bracket[1].toLowerCase(), feature: bracket[2].toLowerCase(), pass: null };
  }
  const passMatch = message.match(/\bpass\s+(\d+)\.(\d+)\b/i);
  if (passMatch) {
    return {
      phase: `phase-${passMatch[1]}`,
      feature: null,
      pass: `Pass ${passMatch[1]}.${passMatch[2]}`,
    };
  }
  const phaseMatch = message.match(/\bphase[\s-]+(\d+)\b/i);
  if (phaseMatch) {
    return { phase: `phase-${phaseMatch[1]}`, feature: null, pass: `Phase ${phaseMatch[1]}` };
  }
  return { phase: null, feature: null, pass: null };
}

function classifyFile(filePath, explicit) {
  const p = toPosix(filePath);

  if (explicit.phase && explicit.feature) {
    return { phase: explicit.phase, feature: explicit.feature, pass: explicit.pass };
  }

  const rules = [
    { re: /(^|\/)(scheduler|AutoCallAlarm|SchedulerRuleEngine|SchedulerQueue)/i, phase: "phase-3", feature: "auto-call-scheduler", pass: "Phase 3" },
    { re: /(^|\/)(presence|ws|DialerWebSocketManager|livestatus|AgentPresence|UserInteractionTracker)/i, phase: "phase-4", feature: "live-status-presence", pass: "Phase 4" },
    { re: /(^|\/)(recording|OemRecordingLocator|FileStabilityChecker|RecordingUploadWorker|disposition|CallLogSyncWorker|CallApi)/i, phase: "phase-2", feature: "call-logging-recordings", pass: "Phase 2" },
    { re: /(^|\/)(performance|PerformanceApi|AgentPerformance|TeamPerformance)/i, phase: "phase-5", feature: "performance-kpis", pass: "Phase 5" },
    { re: /(^|\/)(settings|RecordingPlayerDialog|SettingsHealthScreen|proguard-rules\.pro|provision_agent_device)/i, phase: "phase-6", feature: "qa-player-diagnostics-rollout", pass: "Phase 6" },
    { re: /(^|\/)(campaigns|telephony|SimDialerManager|CallMonitorService|CallLogReader|ActiveCallTracker|Campaign|Lead)/i, phase: "phase-1", feature: "campaigns-sim-dialer", pass: "Phase 1" },
    { re: /(^|\/)(auth|LoginScreen|PermissionOnboarding|navigation|AppNavHost|MainNavigation)/i, phase: "phase-0", feature: "auth-navigation-onboarding", pass: "Pass 0.2" },
    { re: /(^|\/)(data\/local|DialerDatabase|entity|dao|DatabaseModule)/i, phase: "phase-0", feature: "room-database-core", pass: "Pass 0.1" },
    { re: /(^|\/)(core\/network|AuthInterceptor|TokenAuthenticator|NetworkModule|ApiResult)/i, phase: "phase-0", feature: "core-network-security", pass: "Pass 0.1" },
    { re: /(^|\/)(core\/|di\/|designsystem|ui\/theme|DialerApplication|MainActivity)/i, phase: "phase-0", feature: "core-foundation-theme", pass: "Pass 0.1" },
    { re: /(^|\/)(build\.gradle\.kts|settings\.gradle\.kts|gradle\.properties|libs\.versions\.toml|AndroidManifest\.xml|gradlew)/i, phase: "phase-0", feature: "android-gradle-setup", pass: "Pass 0.1" },
    { re: /(^|\/)(src\/test\/|src\/androidTest\/)/i, phase: "phase-6", feature: "automated-tests", pass: "Pass 6.2" },
    { re: /(^|\/)(\.claude\/skills\/|\.githooks\/|\.claude\/scripts\/|CLAUDE\.md|README\.md|\.gitignore)/i, phase: "tooling", feature: "repo-skills-automation", pass: "Tooling" },
  ];

  for (const rule of rules) {
    if (rule.re.test(p)) {
      return {
        phase: explicit.phase || rule.phase,
        feature: explicit.feature || rule.feature,
        pass: explicit.pass || rule.pass,
      };
    }
  }

  return {
    phase: explicit.phase || "phase-0",
    feature: explicit.feature || "app-module",
    pass: explicit.pass || "General",
  };
}

function getNextSequence(dirPath) {
  if (!fs.existsSync(dirPath)) return "001";
  const entries = fs.readdirSync(dirPath);
  let maxNum = 0;
  for (const name of entries) {
    const m = name.match(/^(\d{3})-/);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return String(maxNum + 1).padStart(3, "0");
}

function extractSymbolsFromDiff(diffText) {
  const symbols = new Set();
  const lines = diffText.split(/\r?\n/);
  for (const line of lines) {
    if (!line.startsWith("+") || line.startsWith("+++")) continue;
    const code = line.slice(1).trim();
    const m = code.match(
      /^(?:@[\w.]+\s+)*(?:public|private|internal|protected|sealed|data|open|abstract|suspend|inline|override|\s)*(?:class|interface|object|enum class|fun|val|var)\s+([A-Za-z_][A-Za-z0-9_]*)/
    );
    if (m && m[1]) {
      symbols.add(m[1]);
    }
  }
  return [...symbols].slice(0, 12);
}

function extractMinimalCodeSnippet(files, diffGetter) {
  const codeExts = new Set([".kt", ".java", ".kts", ".xml", ".pro", ".mjs", ".sh", ".ps1"]);
  for (const f of files) {
    const ext = path.extname(f.path).toLowerCase();
    if (!codeExts.has(ext) || f.status === "D") continue;
    const rawDiff = diffGetter(f.path);
    if (!rawDiff) continue;
    const added = rawDiff
      .split(/\r?\n/)
      .filter((l) => l.startsWith("+") && !l.startsWith("+++"))
      .map((l) => l.slice(1))
      .filter((l) => l.trim().length > 0);
    if (added.length === 0) continue;

    // Pick a meaningful window (prefer declaration/signature lines)
    let startIdx = added.findIndex((l) =>
      /(class |interface |object |fun |@Composable|@Hilt|@Entity|@Dao|android:|plugins \{|dependencies \{|function )/.test(l)
    );
    if (startIdx < 0) startIdx = 0;
    const snippetLines = added.slice(startIdx, startIdx + 12);
    const lang =
      ext === ".kt" || ext === ".kts"
        ? "kotlin"
        : ext === ".xml"
          ? "xml"
          : ext === ".mjs"
            ? "javascript"
            : ext === ".ps1"
              ? "powershell"
              : ext === ".sh"
                ? "bash"
                : "";
    return { file: toPosix(f.path), lang, code: snippetLines.join("\n") };
  }
  return null;
}

function buildFlowDiagram(phase, feature, files) {
  const safeLabel = (s) => s.replace(/["<>]/g, "'");
  const touchedLayers = new Set();
  for (const f of files) {
    const p = toPosix(f.path);
    if (/presentation\/|ui\//i.test(p)) touchedLayers.add("UI");
    if (/ViewModel/i.test(p)) touchedLayers.add("ViewModel");
    if (/domain\//i.test(p)) touchedLayers.add("Domain");
    if (/data\/local|Database|Dao|Entity/i.test(p)) touchedLayers.add("RoomDB");
    if (/data\/remote|Api|ws\/|network\//i.test(p)) touchedLayers.add("Network");
    if (/telephony|scheduler|presence|worker/i.test(p)) touchedLayers.add("Background");
    if (/\.claude\/|\.githooks\//i.test(p)) touchedLayers.add("Tooling");
  }

  if (touchedLayers.has("Tooling") && touchedLayers.size === 1) {
    return [
      "```mermaid",
      "flowchart LR",
      '    A["Developer / Agent Commit"] --> B["Git Hook (commit-msg / pre-push)"]',
      '    B --> C["Doc Generator (.claude/scripts)"]',
      `    C --> D["${safeLabel(`.claude/development/${phase}/${feature}`)}"]`,
      "```",
    ].join("\n");
  }

  const nodes = [];
  const edges = [];
  if (touchedLayers.has("UI")) nodes.push('UI["Compose UI Layer"]');
  if (touchedLayers.has("ViewModel")) nodes.push('VM["ViewModel (StateFlow)"]');
  if (touchedLayers.has("Domain")) nodes.push('DOM["Domain / UseCases"]');
  if (touchedLayers.has("Background")) nodes.push('BG["Telephony / Scheduler / Worker"]');
  if (touchedLayers.has("RoomDB")) nodes.push('DB["Room Local DB"]');
  if (touchedLayers.has("Network")) nodes.push('NET["Retrofit / OkHttp / WS"]');

  if (nodes.length >= 2) {
    const ids = nodes.map((n) => n.split("[")[0]);
    for (let i = 0; i < ids.length - 1; i++) {
      edges.push(`    ${ids[i]} --> ${ids[i + 1]}`);
    }
    return ["```mermaid", "flowchart LR", ...nodes.map((n) => `    ${n}`), ...edges, "```"].join("\n");
  }

  const sampleFiles = files.slice(0, 3).map((f) => path.basename(f.path));
  const targetLabel = safeLabel(sampleFiles.join(", ") || feature);
  return [
    "```mermaid",
    "flowchart LR",
    `    A["Commit Change"] --> B["${safeLabel(feature)}"]`,
    `    B --> C["${targetLabel}"]`,
    "```",
  ].join("\n");
}

function buildContextNotes(phase, feature, files) {
  const counts = { A: 0, M: 0, D: 0, R: 0 };
  for (const f of files) {
    const key = f.status[0];
    counts[key] = (counts[key] || 0) + 1;
  }
  const parts = [];
  if (counts.A) parts.push(`${counts.A} added`);
  if (counts.M) parts.push(`${counts.M} modified`);
  if (counts.D) parts.push(`${counts.D} deleted`);
  if (counts.R) parts.push(`${counts.R} renamed`);

  return [
    `- **Harness Alignment:** Scoped to \`${phase}\` / \`${feature}\` per \`.claude/harness/harness.md\`.`,
    `- **Change Footprint:** ${files.length} file(s) (${parts.join(", ") || "updated"}).`,
  ];
}

function splitIntoMax250LineFiles(dirPath, baseFilename, fullMarkdown) {
  const rawLines = fullMarkdown.split(/\r?\n/);
  if (rawLines.length <= MAX_LINES) {
    return [{ filePath: path.join(dirPath, `${baseFilename}.md`), content: rawLines.join("\n") + "\n" }];
  }

  // Split cleanly into parts of <= SPLIT_BODY_TARGET lines + header/footer
  const chunks = [];
  let cursor = 0;
  while (cursor < rawLines.length) {
    let end = Math.min(cursor + SPLIT_BODY_TARGET, rawLines.length);
    if (end < rawLines.length) {
      // Prefer splitting on blank line or heading within last 35 lines
      let bestBreak = -1;
      for (let i = end; i > cursor + 120; i--) {
        if (rawLines[i].trim() === "" || rawLines[i].startsWith("## ")) {
          bestBreak = i;
          break;
        }
      }
      if (bestBreak > cursor) end = bestBreak;
    }
    chunks.push(rawLines.slice(cursor, end));
    cursor = end;
    while (cursor < rawLines.length && rawLines[cursor].trim() === "") cursor++;
  }

  const totalParts = chunks.length;
  const outputs = [];
  for (let i = 0; i < totalParts; i++) {
    const partNum = i + 1;
    const fileName = partNum === 1 ? `${baseFilename}.md` : `${baseFilename}-part-${partNum}.md`;
    const prevName = partNum === 2 ? `${baseFilename}.md` : `${baseFilename}-part-${partNum - 1}.md`;
    const nextName = `${baseFilename}-part-${partNum + 1}.md`;

    const lines = [];
    if (partNum > 1) {
      lines.push(`# Part ${partNum} of ${totalParts}: ${baseFilename}`);
      lines.push("");
      lines.push(`> Continued from [${prevName}](./${prevName})`);
      lines.push("");
    }
    lines.push(...chunks[i]);
    if (partNum < totalParts) {
      lines.push("");
      lines.push(`> Continued in [${nextName}](./${nextName})`);
    }

    // Hard safety guard: never exceed 250 lines
    const finalLines = lines.slice(0, MAX_LINES);
    outputs.push({ filePath: path.join(dirPath, fileName), content: finalLines.join("\n") + "\n" });
  }
  return outputs;
}

function validateAndSplitExistingFile(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, "utf8");
  const lines = raw.split(/\r?\n/);
  if (lines.length <= MAX_LINES) return [];

  const dir = path.dirname(filePath);
  const base = path.basename(filePath, ".md");
  const splitOutputs = splitIntoMax250LineFiles(dir, base, raw);
  for (const out of splitOutputs) {
    fs.writeFileSync(out.filePath, out.content, "utf8");
  }
  return splitOutputs.map((o) => o.filePath);
}

function renderDocument({ phase, feature, pass, subject, body, branch, commitRef, timestamp, files, diffGetter }) {
  const fullDiff = files.map((f) => diffGetter(f.path)).join("\n");
  const symbols = extractSymbolsFromDiff(fullDiff);
  const snippet = extractMinimalCodeSnippet(files, diffGetter);
  const flow = buildFlowDiagram(phase, feature, files);
  const contextNotes = buildContextNotes(phase, feature, files);

  const lines = [];
  lines.push(`# ${subject || `${feature} update`}`);
  lines.push("");
  lines.push(`- **Phase / Pass:** \`${phase}\` (${pass})`);
  lines.push(`- **Feature / Module:** \`${feature}\``);
  lines.push(`- **Branch:** \`${branch}\``);
  lines.push(`- **Commit Ref:** \`${commitRef}\``);
  lines.push(`- **Recorded At:** ${timestamp}`);
  lines.push("");
  lines.push("## Description");
  lines.push(subject || `Updated \`${feature}\` files.`);
  if (body) {
    lines.push("");
    lines.push(body);
  }
  lines.push("");
  lines.push("## Context of Changes Made");
  lines.push(...contextNotes);
  if (symbols.length > 0) {
    lines.push(`- **Key Symbols Touched:** ${symbols.map((s) => `\`${s}\``).join(", ")}`);
  }
  lines.push("");
  lines.push("## Flow Diagram");
  lines.push(flow);

  if (snippet) {
    lines.push("");
    lines.push(`## Key Code Snippet (\`${snippet.file}\`)`);
    lines.push(`\`\`\`${snippet.lang}`);
    lines.push(snippet.code);
    lines.push("```");
  }

  lines.push("");
  lines.push("## Changed Files");
  for (const f of files) {
    lines.push(`- \`[${f.status}]\` \`${toPosix(f.path)}\``);
  }

  return lines.join("\n");
}

function groupFilesByFeature(fileEntries, message) {
  const explicit = parseExplicitPhaseTag(message);
  const groups = new Map();
  for (const entry of fileEntries) {
    const info = classifyFile(entry.path, explicit);
    const key = `${info.phase}::${info.feature}`;
    if (!groups.has(key)) {
      groups.set(key, { ...info, files: [] });
    }
    groups.get(key).files.push(entry);
  }
  return [...groups.values()];
}

function writeDocsForChange({ fileEntries, message, branch, commitRef, diffGetter }) {
  const lines = message.split(/\r?\n/).filter((l) => !l.trim().startsWith("#"));
  const subject = (lines[0] || "Update project files").trim();
  const body = lines.slice(1).join("\n").trim();
  const timestamp = new Date().toISOString();

  const groups = groupFilesByFeature(fileEntries, message);
  const written = [];

  for (const group of groups) {
    const dirPath = path.join(DEV_ROOT, group.phase, group.feature);
    fs.mkdirSync(dirPath, { recursive: true });
    const seq = getNextSequence(dirPath);
    const slug = slugify(subject);
    const baseName = `${seq}-${slug}`;

    const md = renderDocument({
      phase: group.phase,
      feature: group.feature,
      pass: group.pass,
      subject,
      body,
      branch,
      commitRef,
      timestamp,
      files: group.files,
      diffGetter,
    });

    const outputs = splitIntoMax250LineFiles(dirPath, baseName, md);
    for (const out of outputs) {
      fs.writeFileSync(out.filePath, out.content, "utf8");
      written.push(out.filePath);
    }
  }
  return written;
}

function parseNameStatus(output) {
  if (!output) return [];
  return output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(/\t+/);
      const status = parts[0];
      const filePath = parts.length >= 3 ? parts[2] : parts[1];
      return { status, path: filePath };
    })
    .filter((f) => f.path && !toPosix(f.path).startsWith(".claude/development/"));
}

function isDevDocPath(p) {
  const norm = toPosix(p);
  return norm.startsWith(".claude/development/") && norm.endsWith(".md");
}

function walkMarkdownFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkMarkdownFiles(full));
    else if (entry.name.endsWith(".md")) results.push(full);
  }
  return results;
}

function runStagedMode(msgFile) {
  if (process.env.AK_SKIP_DEV_DOCS === "1") return;
  const rawMsg = msgFile && fs.existsSync(msgFile) ? fs.readFileSync(msgFile, "utf8") : "";
  const cleanMsg = rawMsg
    .split(/\r?\n/)
    .filter((l) => !l.trim().startsWith("#"))
    .join("\n")
    .trim();

  if (cleanMsg && /^(Merge |Revert |docs\(dev\):)/i.test(cleanMsg)) {
    return;
  }

  const allStaged = gitSafe(["diff", "--cached", "--name-status"]);
  const stagedLines = allStaged ? allStaged.split(/\r?\n/).filter(Boolean) : [];
  const stagedDocFiles = stagedLines
    .map((l) => l.split(/\t+/).pop())
    .filter((p) => p && isDevDocPath(p));

  // Always enforce <= 250 lines on any already-staged .claude/development/*.md files
  if (stagedDocFiles.length > 0) {
    const extraToStage = [];
    for (const docPath of stagedDocFiles) {
      extraToStage.push(...validateAndSplitExistingFile(docPath));
    }
    if (extraToStage.length > 0) {
      git(["add", "--", ...extraToStage]);
    }
    return;
  }

  const fileEntries = parseNameStatus(allStaged);
  if (fileEntries.length === 0) return;

  const branch = gitSafe(["rev-parse", "--abbrev-ref", "HEAD"]) || "HEAD";
  const inferredTitle = (() => {
    if (cleanMsg) return cleanMsg;
    const primaryNames = fileEntries
      .slice(0, 2)
      .map((f) => path.basename(f.path, path.extname(f.path)));
    const suffix = fileEntries.length > 2 ? ` (+${fileEntries.length - 2} more)` : "";
    return `Update ${primaryNames.join(", ")}${suffix}`;
  })();

  const written = writeDocsForChange({
    fileEntries,
    message: inferredTitle,
    branch,
    commitRef: `staged (${branch})`,
    diffGetter: (p) => gitSafe(["diff", "--cached", "--", p]),
  });

  if (written.length > 0) {
    git(["add", "--", ...written]);
  }
}

function runSingleCommitMode(sha) {
  const msg = git(["show", "-s", "--format=%B", sha]);
  const rawFiles = gitSafe(["diff-tree", "--no-commit-id", "--name-status", "-r", "--root", sha]);
  const fileEntries = parseNameStatus(rawFiles);
  if (fileEntries.length === 0) return [];

  const branch = gitSafe(["rev-parse", "--abbrev-ref", "HEAD"]) || "HEAD";
  const shortSha = git(["rev-parse", "--short", sha]);
  return writeDocsForChange({
    fileEntries,
    message: msg,
    branch,
    commitRef: shortSha,
    diffGetter: (p) => gitSafe(["show", "--format=", "--unified=3", sha, "--", p]),
  });
}

function runPrePushMode() {
  if (process.env.AK_SKIP_DEV_DOCS === "1") return;

  // Enforce <= 250 lines on all existing docs under .claude/development/
  const modifiedBySplit = [];
  for (const mdFile of walkMarkdownFiles(DEV_ROOT)) {
    modifiedBySplit.push(...validateAndSplitExistingFile(mdFile));
  }

  const stdin = fs.readFileSync(0, "utf8").trim();
  const refs = stdin ? stdin.split(/\r?\n/).filter(Boolean) : [];
  const commitsToCheck = new Set();

  for (const line of refs) {
    const [, localSha, , remoteSha] = line.split(/\s+/);
    if (!localSha || /^0+$/.test(localSha)) continue;
    const range = !remoteSha || /^0+$/.test(remoteSha) ? localSha : `${remoteSha}..${localSha}`;
    const list = gitSafe(["rev-list", "--reverse", "--no-merges", range]);
    if (list) {
      for (const c of list.split(/\r?\n/).filter(Boolean)) commitsToCheck.add(c);
    }
  }

  const existingDocContents = walkMarkdownFiles(DEV_ROOT)
    .map((f) => fs.readFileSync(f, "utf8"))
    .join("\n");

  const newlyGenerated = [...modifiedBySplit];
  for (const sha of commitsToCheck) {
    const msg = gitSafe(["show", "-s", "--format=%B", sha]).trim();
    if (!msg || /^(Merge |Revert |docs\(dev\):)/i.test(msg)) continue;

    const changed = gitSafe(["diff-tree", "--no-commit-id", "--name-only", "-r", "--root", sha]);
    const changedList = changed ? changed.split(/\r?\n/).filter(Boolean) : [];
    const nonDocFiles = changedList.filter((p) => !isDevDocPath(p));
    if (nonDocFiles.length === 0) continue;

    const hasInlineDoc = changedList.some((p) => isDevDocPath(p));
    const shortSha = git(["rev-parse", "--short", sha]);
    const alreadyReferenced = existingDocContents.includes(`\`${shortSha}\``);

    if (!hasInlineDoc && !alreadyReferenced) {
      newlyGenerated.push(...runSingleCommitMode(sha));
    }
  }

  if (newlyGenerated.length > 0) {
    git(["add", "--", DEV_ROOT]);
    git(["commit", "--no-verify", "--only", "-m", "docs(dev): add missing development changelog docs", "--", DEV_ROOT]);
    console.error(
      `[dev-changelog-docs] Generated and committed ${newlyGenerated.length} missing/split doc file(s) under .claude/development/.\n` +
        `Please re-run 'git push' to push the updated commit history.`
    );
    process.exit(1);
  }
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes("--staged")) {
    const idx = args.indexOf("--msg-file");
    const msgFile = idx >= 0 ? args[idx + 1] : null;
    runStagedMode(msgFile);
  } else if (args.includes("--verify-push")) {
    runPrePushMode();
  } else if (args.includes("--commit")) {
    const idx = args.indexOf("--commit");
    const sha = args[idx + 1] || "HEAD";
    const written = runSingleCommitMode(sha);
    console.log(written.join("\n"));
  } else {
    console.error("Usage: generate-dev-docs.mjs [--staged --msg-file <path> | --verify-push | --commit <sha>]");
    process.exit(2);
  }
}

main();
