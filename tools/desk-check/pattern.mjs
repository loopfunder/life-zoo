#!/usr/bin/env node
// Node 22, trusted base code. The candidate is only ever read as UTF-8 JSON.
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { decodeUtf8, FileLimitError, finish, readBoundedFile, summary } from './lib/common.mjs';
import { parseStrictJson } from './lib/strict-json.mjs';
import { bounds, decode, encode, makeBudget, orbit, proveInteraction, representativeFromStart, symmetryKey, VerificationError } from './lib/life.mjs';

export const IDS = Object.freeze(Array.from({ length: 35 }, (_, i) => `z${String(i + 1).padStart(3, '0')}`));
const validId = (id) => IDS.includes(id);
export const LIMITS = Object.freeze({ bytes: 4096, width: 32, height: 32, population: 256, period: 32, work: 12_000_000 });
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const reject = (message) => { throw new VerificationError(message); };

export function readText(file) {
  try {
    const decoded = decodeUtf8(readBoundedFile(file, LIMITS.bytes, 'file'));
    if (decoded.reason) reject(decoded.reason);
    return decoded.text;
  } catch (error) {
    if (error instanceof FileLimitError) reject(error.message);
    throw error;
  }
}

export function parsePattern(text, expectedId) {
  if (typeof text !== 'string' || text.length > LIMITS.bytes || Buffer.byteLength(text) > LIMITS.bytes) reject(`submit UTF-8 JSON of at most ${LIMITS.bytes} bytes`);
  if (text.startsWith('\ufeff')) reject('remove the leading byte order mark');
  if (text.includes('\0')) reject('remove the NUL character');
  let pattern;
  try {
    pattern = parseStrictJson(text, { maxDepth: 2, maxLength: LIMITS.bytes });
  } catch (error) {
    // The kit parser quotes duplicate keys. Never send untrusted text into logs.
    const message = error.message.replace(/duplicate key "[\s\S]*"(?= at character \d+$)/, 'duplicate key');
    reject(`invalid JSON: ${message}`);
  }
  if (!pattern || typeof pattern !== 'object' || Array.isArray(pattern)) reject('use a JSON object');
  if (Object.keys(pattern).length !== 3 ||
      !Object.hasOwn(pattern, 'id') || !Object.hasOwn(pattern, 'rows') || !Object.hasOwn(pattern, 'title')) {
    reject('use exactly the fields id, title and rows');
  }
  if (!validId(pattern.id)) reject('id must be z001 to z035');
  if (expectedId !== undefined && pattern.id !== expectedId) reject('id must equal the file name without .json');
  if (typeof pattern.title !== 'string' || !pattern.title.trim() ||
      pattern.title !== pattern.title.trim() || [...pattern.title].length > 60 ||
      /[^\p{L}\p{M}\p{N} '’-]|\p{Default_Ignorable_Code_Point}/u.test(pattern.title) || !/[\p{L}\p{N}]/u.test(pattern.title)) {
    reject('title must be 1–60 characters, include a letter or number, and use letters, marks, numbers, internal spaces, apostrophes or hyphens without invisible controls');
  }

  const { rows } = pattern;
  if (!Array.isArray(rows) || !rows.length || rows.length > LIMITS.height) reject(`rows must contain 1–${LIMITS.height} strings`);
  const width = rows[0]?.length;
  if (typeof rows[0] !== 'string') reject('row 1 must be a string');
  if (!width || width > LIMITS.width) reject(`row width must be 1–${LIMITS.width}`);
  const cells = new Set();
  for (const [y, row] of rows.entries()) {
    if (typeof row !== 'string') reject(`row ${y + 1} must be a string`);
    if (row.length !== width) reject(`row ${y + 1} must have the same width as row 1`);
    if (/[^o.]/.test(row)) reject(`row ${y + 1} may contain only lowercase o and .`);
    for (let x = 0; x < width; x++) if (row[x] === 'o') cells.add(encode(x, y));
  }
  if (!cells.size) reject('include at least one live cell (o)');
  if (cells.size > LIMITS.population) reject(`starting population is ${cells.size}; the format allows at most ${LIMITS.population} live cells`);
  const box = bounds(cells);
  const crop = encode(box.left, box.top) - encode(0, 0);
  return { pattern, start: new Set([...cells].map((cell) => cell - crop)), box };
}

function integer(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

function validateSpec(spec) {
  const names = ['kind', 'period', 'max_width', 'max_height', 'max_population'];
  if (Object.hasOwn(spec ?? {}, 'quality')) {
    names.push('quality');
    const q = spec.quality;
    if (!q || Object.keys(q).length !== 3 || !integer(q.peak, 1, 4096) ||
        !integer(q.active, 1, 4096) || !integer(q.distance, 1, 100)) {
      reject('base item spec has invalid quality limits; contact the project maintainer');
    }
  }
  if (spec?.kind === 'spaceship') names.push('dx', 'dy');
  if (!spec || typeof spec !== 'object' || Array.isArray(spec) ||
      Object.keys(spec).length !== names.length || !names.every((key) => Object.hasOwn(spec, key)) ||
      !['oscillator', 'spaceship'].includes(spec.kind) || !integer(spec.period, 2, LIMITS.period) ||
      !integer(spec.max_width, 1, LIMITS.width) || !integer(spec.max_height, 1, LIMITS.height) ||
      !integer(spec.max_population, 1, LIMITS.population) ||
      (spec.kind === 'spaceship' && (!integer(spec.dx, -spec.period, spec.period) ||
        !integer(spec.dy, -spec.period, spec.period) || (!spec.dx && !spec.dy)))) {
    reject('base item spec is missing or invalid; ask the project maintainer to fix it');
  }
}

export function loadSpec(dir, id, { publishedText } = {}) {
  if (!validId(id)) reject('unknown enclosure id; choose z001 to z035');
  let item;
  try {
    item = JSON.parse(readText(join(dir, `${id}.json`)));
  } catch {
    reject(`base item spec for ${id} could not be read; choose an open enclosure or contact the maintainer`);
  }
  if (item?.item_id !== id || item?.slot_path !== `patterns/${id}.json`) reject(`base item spec for ${id} has the wrong id or slot path`);
  validateSpec(item.spec);
  if (!item.spec.quality) reject('base item spec is missing the quality limits; contact the project maintainer');
  if (publishedText !== undefined) {
    const archived = JSON.parse(readFileSync(join(dirname(dir), 'legacy.json'), 'utf8'))[id];
    if (archived && createHash('sha256').update(publishedText).digest('hex') === archived.sha256) {
      validateSpec(archived.spec);
      return archived.spec;
    }
  }
  return item.spec;
}

export function loadExistingKeys(dir, { skipName } = {}) {
  try {
    if (!lstatSync(dir).isDirectory()) reject('not a directory');
  } catch {
    reject('the base collection is missing or is not a directory; contact the project maintainer');
  }
  const spend = makeBudget(LIMITS.work);
  const keys = new Map();
  for (const id of IDS) {
    const name = `${id}.json`;
    if (name === skipName) continue;
    let text;
    try {
      text = readText(join(dir, name));
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      reject(`could not read merged pattern ${name}; contact the project maintainer`);
    }
    try {
      keys.set(symmetryKey(parsePattern(text, id).start, spend), name);
    } catch {
      reject(`could not verify merged pattern ${name}; contact the project maintainer`);
    }
  }
  return keys;
}

// The minimum-population phase keeps the same signature through a phase change.
// Resolve tied populations by the sorted, dihedral-invariant key.
function representative(frames, spend) {
  const minimum = Math.min(...frames.map(frame => frame.size));
  return frames.filter(frame => frame.size === minimum)
    .map(frame => symmetryKey(frame, spend)).sort()[0];
}

function cellsFromKey(key) {
  return new Set(key.split(',').map(value => encode(Number(value) % 256, Math.floor(Number(value) / 256))));
}

function enforceDistance(frames, existing, limit) {
  if (!existing?.size) return;
  const candidate = cellsFromKey(representative(frames, makeBudget(LIMITS.work)));
  const box = bounds(candidate);
  const views = [];
  for (const transpose of [false, true]) {
    for (const sx of [false, true]) {
      for (const sy of [false, true]) {
        const view = new Set();
        for (const cell of candidate) {
          const [column, row] = decode(cell);
          const x = sx ? box.right - column : column;
          const y = sy ? box.bottom - row : row;
          view.add(transpose ? encode(y, x) : encode(x, y));
        }
        views.push(view);
      }
    }
  }
  for (const [key, name] of existing) {
    const peer = cellsFromKey(representativeFromStart(cellsFromKey(key), makeBudget(LIMITS.work)));
    let best = 0;
    for (const view of views) {
      let shared = 0;
      for (const cell of peer) if (view.has(cell)) shared++;
      best = Math.max(best, shared);
    }
    const union = candidate.size + peer.size - best;
    if (100 * (union - best) < limit * union) {
      const score = 100 * (union - best) / union;
      reject(`orbit distance from patterns/${name} is ${score.toFixed(2)}%; this slot needs at least ${limit}% (short by ${(limit - score).toFixed(2)} points); change the working shape`);
    }
  }
}

function measureCycle({ frames, displacement }, spend) {
  const changed = new Set();
  let peak = 0;
  for (const [i, frame] of frames.entries()) {
    const next = frames[(i + 1) % frames.length];
    const shift = i === frames.length - 1 ? displacement : 0;
    spend(frame.size + next.size + 1);
    peak = Math.max(peak, frame.size);
    for (const cell of frame) if (!next.has(cell - shift)) changed.add(cell);
    for (const cell of next) if (!frame.has(cell + shift)) changed.add(cell + shift);
  }
  return { peak, active: changed.size };
}

export function checkPattern(text, { expectedId, spec, existing, workLimit = LIMITS.work, includeFrames = false } = {}) {
  try {
    const { start, box } = parsePattern(text, expectedId);
    validateSpec(spec);
    if (box.width > spec.max_width || box.height > spec.max_height) {
      reject(`starting bounding box is ${box.width} × ${box.height}; this enclosure allows ${spec.max_width} × ${spec.max_height}`);
    }
    if (start.size > spec.max_population) {
      reject(`starting population is ${start.size}; this enclosure allows ${spec.max_population} live cells`);
    }
    const spend = makeBudget(Math.min(LIMITS.work, workLimit));
    const cycle = orbit(start, spec, spend);
    if (existing?.size) {
      // Every base file is a verified periodic orbit. Its starting phase must
      // occur in a matching candidate orbit, so base phases need no replay.
      for (const frame of cycle.frames) {
        const copy = existing.get(symmetryKey(frame, spend));
        if (copy) reject(`this is a copy of patterns/${copy} under phase, translation, turn or mirror; submit a different orbit`);
      }
    }
    proveInteraction(cycle, spend);
    const metrics = measureCycle(cycle, spend);
    if (spec.quality) {
      for (const [key, label] of [['peak', 'peak live cells'], ['active', 'changing lattice sites']]) {
        const required = spec.quality[key];
        if (metrics[key] < required) reject(`${metrics[key]} ${label}; this slot needs at least ${required} (add ${required - metrics[key]})`);
      }
      enforceDistance(cycle.frames, existing, spec.quality.distance);
    }
    const stats = {
      ...metrics,
      kind: spec.kind, period: spec.period, dx: spec.dx ?? 0, dy: spec.dy ?? 0,
      width: box.width, height: box.height, population: start.size,
    };
    const frames = includeFrames ? cycle.frames.map((frame) => [...frame].map(decode)) : undefined;
    return { ok: true, errors: [], stats, frames };
  } catch (error) {
    if (!(error instanceof VerificationError)) throw error;
    return { ok: false, errors: [error.message], stats: null };
  }
}

export function statsSummary(id, stats) {
  if (!stats) return id;
  const { kind, period, dx, dy, width, height, population } = stats;
  const motion = kind === 'spaceship' ? `, drift ${dx},${dy}` : '';
  return `${id} (${kind}, period ${period}${motion}, ${width} x ${height}, ${population} live cells)`;
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      gate: { type: 'string' }, out: { type: 'string' }, id: { type: 'string' },
      existing: { type: 'string' }, specs: { type: 'string' },
    },
  });
  const out = values.out ? resolve(values.out) : null;
  const verdict = (result) => {
    process.exitCode = finish(out, { stage: 'pattern', ...result });
  };
  let itemId;
  try {
    let file = positionals[0];
    if (!values.gate && (!file || positionals.length !== 1)) {
      console.log('usage: node tools/desk-check/pattern.mjs <pattern.json> [--id z004] [--existing patterns] [--specs desk/items]');
      process.exitCode = 2;
      return;
    }
    if (values.gate) {
      const gate = JSON.parse(readFileSync(values.gate, 'utf8'));
      itemId = gate?.item_id;
      if (gate?.kind !== 'add' && gate?.kind !== 'remove') reject('gate.json has an unknown kind');
      if (!validId(itemId) || gate.path !== `patterns/${itemId}.json`) reject('gate.json has an invalid enclosure id or slot path');
      if (gate.kind === 'remove') {
        verdict({ kind: 'remove', accepted: true, item_id: itemId, summary: `removal of ${gate.path} by the desk` });
        return;
      }
      if (gate.file !== 'submission.json') reject('gate.json does not name the fixed submission.json data file');
      if (!values.existing || !values.specs) reject('the pattern stage needs --existing and --specs from the base checkout');
      file = join(dirname(values.gate), 'submission.json');
    } else {
      itemId = values.id ?? basename(file, '.json');
    }

    const spec = loadSpec(values.specs ?? join(ROOT, 'desk', 'items'), itemId);
    const text = readText(file);
    const dir = values.existing ?? join(ROOT, 'patterns');
    const isSlotFile = !values.gate && resolve(file) === resolve(dir, `${itemId}.json`);
    const existing = loadExistingKeys(dir, { skipName: isSlotFile ? `${itemId}.json` : undefined });
    const result = checkPattern(text, { expectedId: itemId, spec, existing });
    if (!result.ok) reject(result.errors[0]);
    const line = statsSummary(itemId, result.stats);
    summary(`### desk-check: ${line}`);
    verdict({ accepted: true, item_id: itemId, summary: line, stats: result.stats });
  } catch (error) {
    const reason = error instanceof VerificationError ? error.message : 'could not read or verify the input or base files; check paths and contact the maintainer if this persists';
    summary(`### desk-check: rejected\n\n${reason}`);
    verdict({ accepted: false, item_id: validId(itemId) ? itemId : undefined, reason });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
