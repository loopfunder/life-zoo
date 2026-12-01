#!/usr/bin/env node
import { credit, addedCredit } from './history.mjs';
import { loadProject } from '../desk-check/lib/common.mjs';
// Build the static zoo index. Use --no-history for a preview without repository metadata.
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IDS, LIMITS, checkPattern, loadSpec, parsePattern, readText } from '../desk-check/pattern.mjs';
import { makeThumbs } from '../make-thumbs.mjs';
import { makeBudget, symmetryKey } from '../desk-check/lib/life.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export { handleFrom, parseLog } from './history.mjs';
export function authorFrom(record) {
  return credit(record, loadProject(join(ROOT, 'desk/project.json')).desk_bot_id);
}

// Entries supply trusted item specs. Content contributes a title and initial
// grid, while frames, statistics and credit come from the checker and history.
export function buildPatternsIndex(entries, seedIds = []) {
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
      author: authorFrom(entry) ?? (seedIds.includes(id) ? 'Life Zoo' : 'unknown'),
      ...proof.stats,
      frames: proof.frames,
    });
  }
  return { index: { version: 1, generated_by: 'tools/registry/build-patterns-index.mjs', patterns }, skipped };
}

// Reserved enclosures stay off the work list even if a seed is withdrawn.
export function withEnclosures(index, items, seedIds) {
  const byId = new Map(items.map(item => [item.item_id, item]));
  const closed = new Set([...seedIds, ...index.patterns.map(pattern => pattern.id)]);
  const patterns = index.patterns.map(pattern => ({
    ...pattern, tier: byId.get(pattern.id).detail.tier, preview: `thumbs/${pattern.id}.svg`,
  }));
  const open = items.filter(item => !closed.has(item.item_id)).map(({ item_id, title, detail }) => ({
    id: item_id, title, ...detail, preview: `thumbs/slot-${item_id}.svg`,
  }));
  return { ...index, patterns, open };
}

export function serialize(index) {
  return `${JSON.stringify(index)}\n`;
}

export function addedBy(file, cwd = ROOT) {
  return addedCredit("patterns/" + file, cwd);
}

export async function main() {
  const dir = join(ROOT, 'patterns');
  const specs = join(ROOT, 'desk', 'items');
  const noHistory = process.argv.includes('--no-history');
  const { seedIds } = JSON.parse(readFileSync(join(ROOT, 'desk', 'kit.json'), 'utf8'));
  const items = IDS.map(id => JSON.parse(readFileSync(join(specs, `${id}.json`), 'utf8')));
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
    const text = readText(path);
    entries.push({
      file, text, spec: loadSpec(specs, id, { publishedText: text }),
      ...(noHistory ? {} : addedBy(file)),
    });
  }
  const { index, skipped } = buildPatternsIndex(entries, seedIds);
  if (skipped.length) {
    for (const { file, reason } of skipped) console.error(`${file}: ${reason}`);
    process.exitCode = 1;
    return;
  }
  const check = process.argv.includes('--check');
  await makeThumbs(ROOT, { check });
  const next = serialize(withEnclosures(index, items, seedIds));
  const target = join(dir, 'index.json');
  let prev = '';
  try {
    prev = readFileSync(target, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (check) {
    if (prev !== next) {
      console.error('patterns/index.json is out of date');
      process.exitCode = 1;
    }
    return;
  }
  if (prev !== next) writeFileSync(target, next);
  console.log(`patterns/index.json: ${index.patterns.length} patterns${prev === next ? ' (unchanged)' : ''}`);
}
