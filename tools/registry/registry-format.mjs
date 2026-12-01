#!/usr/bin/env node
import { credit, addedCredit } from './history.mjs';
import { loadProject } from '../desk-check/lib/common.mjs';
// Build the static zoo index. Use --no-history for a preview without repository metadata.
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IDS, LIMITS, checkPattern, loadSpec, parsePattern, readText } from '../desk-check/pattern.mjs';
import { makeBudget, symmetryKey } from '../desk-check/lib/life.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export { handleFrom, parseLog } from './history.mjs';
export function authorFrom(record) {
  return credit(record, loadProject(join(ROOT, 'desk/project.json')).desk_bot_id);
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
  return addedCredit("patterns/" + file, cwd);
}

export function main() {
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
