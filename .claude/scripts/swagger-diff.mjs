#!/usr/bin/env node
// Diff the live CRM Swagger (OpenAPI JSON) against the newest snapshot in .claude/backend/swagger/.
// No dependencies (Node 18+ for global fetch).
//
//   node .claude/scripts/swagger-diff.mjs              # fetch live staging JSON and diff
//   node .claude/scripts/swagger-diff.mjs --file x.json   # diff a local JSON instead of fetching
//   node .claude/scripts/swagger-diff.mjs --save       # also write a new dated snapshot when it differs
//
// Exit code: 0 = no differences, 1 = differences found, 2 = error.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_URL = 'https://staging.akclinics.com/docs?api-docs.json';
const SNAPSHOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'backend', 'swagger');
const SNAPSHOT_RE = /^crm-api-v1\.stg\.(\d{4}-\d{2}-\d{2})\.json$/;

const args = process.argv.slice(2);
const argValue = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

function newestSnapshot() {
  const files = readdirSync(SNAPSHOT_DIR).filter((f) => SNAPSHOT_RE.test(f)).sort();
  if (files.length === 0) throw new Error(`No snapshot found in ${SNAPSHOT_DIR}`);
  return join(SNAPSHOT_DIR, files[files.length - 1]);
}

async function loadLive() {
  const file = argValue('--file');
  if (file) return JSON.parse(readFileSync(file, 'utf8'));
  const url = argValue('--url') ?? DEFAULT_URL;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`);
  return res.json();
}

// Stable stringify so key order does not count as a change.
const stable = (v) =>
  Array.isArray(v)
    ? `[${v.map(stable).join(',')}]`
    : v && typeof v === 'object'
      ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`
      : JSON.stringify(v);

const operations = (doc) => {
  const out = new Map();
  for (const [path, item] of Object.entries(doc.paths ?? {})) {
    for (const [method, op] of Object.entries(item)) out.set(`${method.toUpperCase()} ${path}`, op);
  }
  return out;
};

function diffMaps(label, live, snap, lines) {
  const added = [...live.keys()].filter((k) => !snap.has(k));
  const removed = [...snap.keys()].filter((k) => !live.has(k));
  const changed = [...live.keys()].filter((k) => snap.has(k) && stable(live.get(k)) !== stable(snap.get(k)));
  if (added.length + removed.length + changed.length === 0) return 0;
  lines.push(`\n## ${label}`);
  added.forEach((k) => lines.push(`  + ${k}`));
  removed.forEach((k) => lines.push(`  - ${k}`));
  changed.forEach((k) => lines.push(`  ~ ${k}`));
  return added.length + removed.length + changed.length;
}

async function main() {
  const snapPath = newestSnapshot();
  const snap = JSON.parse(readFileSync(snapPath, 'utf8'));
  const live = await loadLive();
  const lines = [`Snapshot: ${snapPath}`];

  let count = 0;
  count += diffMaps('Operations', operations(live), operations(snap), lines);
  count += diffMaps(
    'Schemas',
    new Map(Object.entries(live.components?.schemas ?? {})),
    new Map(Object.entries(snap.components?.schemas ?? {})),
    lines,
  );
  count += diffMaps(
    'Security schemes',
    new Map(Object.entries(live.components?.securitySchemes ?? {})),
    new Map(Object.entries(snap.components?.securitySchemes ?? {})),
    lines,
  );
  for (const key of ['info', 'servers', 'tags']) {
    if (stable(live[key]) !== stable(snap[key])) {
      lines.push(`\n## ${key}: changed`);
      count += 1;
    }
  }

  if (count === 0) {
    console.log(`${lines[0]}\nNo differences.`);
    return 0;
  }
  console.log(lines.join('\n'));
  console.log(`\n${count} difference(s). Update CRM_API_v1.md and its Gap Register.`);

  if (args.includes('--save')) {
    const today = new Date().toISOString().slice(0, 10);
    const out = join(SNAPSHOT_DIR, `crm-api-v1.stg.${today}.json`);
    writeFileSync(out, JSON.stringify(live, null, 4));
    console.log(`Saved ${out}`);
  }
  return 1;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(`swagger-diff: ${err.message}`);
    process.exit(2);
  },
);
