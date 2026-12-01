#!/usr/bin/env node
// Build the static zoo index. Use --no-history for a preview without repository metadata.
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IDS, LIMITS, checkPattern, loadSpec, parsePattern, readText } from '../desk-check/pattern.mjs';
import { makeBudget, symmetryKey } from '../desk-check/lib/life.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const HANDLE_RE = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
const NOREPLY_RE = /^(?:[0-9]+\+)?([A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38})@users\.noreply\.github\.com$/i;
const DESK_APP_RE = /^363262555\+loopfunder-desk\[bot\]@users\.noreply\.github\.com$/;
const BUILDER_LINE_RE = /^Builder: ~([A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38})$/;

export function handleFrom({ email, name }) {
  const m = NOREPLY_RE.exec(email ?? '');
  if (m) return m[1].toLowerCase();
  if (typeof name === 'string' && HANDLE_RE.test(name)) return name.toLowerCase();
  return null;
}

export function authorFrom({ email, name, message }) {
  if (DESK_APP_RE.test(email ?? '')) {
    for (const line of String(message ?? '').split(/\r?\n/)) {
      const m = BUILDER_LINE_RE.exec(line);
      if (m) return `~${m[1].toLowerCase()}`;
    }
  }
  return handleFrom({ email, name });
}

// git log output, one record per adding commit ("e-mail NUL name NUL message RS"), newest first
// (--topo-order: a commit is listed before its ancestors whatever its date says). The commit that
// added the file as it exists now is the first record.
export function parseLog(out) {
  const records = String(out).split('\x1e').map((r) => r.replace(/^\n/, '')).filter((r) => r.trim());
  const newest = records[0];
  if (!newest) return {};
  const [email, name, message] = newest.split('\0');
  return { email, name, message };
}

// Entries supply trusted item specs. Content contributes a title and initial
// grid, while frames, statistics and credit come from the checker and history.
export function buildPatternsIndex(entries) {
  const patterns = [];
  const skipped = [];
  const existing = new Map();
  const spend = makeBudget(LIMITS.work);
  for (const entry of [...entries].sort((a, b) => a.file.localeCompare(b.file))) {
    const id = entry.file.replace(/\.json$/, '');
    const proof = checkPattern(entry.text, { expectedId: id, spec: entry.spec, existing, includeFrames: true });
    if (!proof.ok) {
      skipped.push({ file: entry.file, reason: proof.errors[0] });
      continue;
    }
    const { pattern, start } = parsePattern(entry.text, id);
    existing.set(symmetryKey(start, spend), entry.file);
    patterns.push({
      id,
      title: pattern.title,
      author: authorFrom(entry) ?? (IDS.slice(0, 3).includes(id) ? 'Life Zoo' : 'unknown'),
      ...proof.stats,
      frames: proof.frames,
    });
  }
  return { index: { version: 1, generated_by: 'tools/registry/build-patterns-index.mjs', patterns }, skipped };
}

export function serialize(index) {
  return `${JSON.stringify(index)}\n`;
}

export function addedBy(file, cwd = ROOT) {
  try {
    return parseLog(execFileSync('git', ['log', '--topo-order', '--diff-filter=A', '--format=%ae%x00%an%x00%B%x1e', '--', `patterns/${file}`], { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString());
  } catch {
    return {};
  }
}

function main() {
  const dir = join(ROOT, 'patterns');
  const specs = join(ROOT, 'desk', 'items');
  const noHistory = process.argv.includes('--no-history');
  const entries = [];
  for (const id of IDS) {
    const file = `${id}.json`;
    const path = join(dir, file);
    try {
      lstatSync(path);
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    entries.push({
      file, text: readText(path), spec: loadSpec(specs, id),
      ...(noHistory ? {} : addedBy(file)),
    });
  }
  const { index, skipped } = buildPatternsIndex(entries);
  if (skipped.length) {
    for (const { file, reason } of skipped) console.error(`${file}: ${reason}`);
    process.exitCode = 1;
    return;
  }
  const next = serialize(index);
  const target = join(dir, 'index.json');
  let prev = '';
  try {
    prev = readFileSync(target, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (process.argv.includes('--check')) {
    if (prev !== next) {
      console.error('patterns/index.json is out of date');
      process.exitCode = 1;
    }
    return;
  }
  if (prev !== next) writeFileSync(target, next);
  console.log(`patterns/index.json: ${index.patterns.length} patterns${prev === next ? ' (unchanged)' : ''}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
