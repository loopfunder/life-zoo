import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { makePatternDirectory, seedPatterns } from '../tools/test-fixtures/patterns.mjs';

const engine = new URL('../tools/desk-check/pattern.mjs', import.meta.url);
const rows = ['ooo'];
const spec = { kind: 'oscillator', period: 2, max_width: 32, max_height: 32, max_population: 256 };
const data = (rows, fields = {}) => JSON.stringify({ id: 'z004', title: 'Test specimen', rows, ...fields });
let api;

test('a compact clock has exact period two and checks through the command line', (t) => {
  const base = makePatternDirectory(t, [{id:'z004', title:'Clock', rows:['..o.','o.o.','.o.o','.o..']}]);
  const result = spawnSync(process.execPath, ['tools/desk-check/pattern.mjs', join(base, 'z004.json'), '--existing', base],
    { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /^ACCEPTED: z004 \(oscillator, period 2,/m);
});

test('site exposes a keyboard-operable gallery and motion controls', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<main\b/);
  assert.match(html, /<h1[^>]*>Life Zoo<\/h1>/);
  assert.match(html, /id="gallery"/);
  assert.match(html, /<button[^>]*id="motion"/);
  assert.match(html, /<button[^>]*id="step"/);
  assert.match(html, /Add a piece with your own agent/);
});

function judge(rows, rules = spec, options = {}) {
  return api.checkPattern(data(rows), { expectedId: 'z004', spec: rules, ...options });
}

// Independent dense coordinate scan. It considers empty centers as well as occupied ones.
function bruteStep(points) {
  if (!points.length) return [];
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const next = [];
  for (let y = Math.min(...ys) - 1; y <= Math.max(...ys) + 1; y++) {
    for (let x = Math.min(...xs) - 1; x <= Math.max(...xs) + 1; x++) {
      const around = points.filter(([a, b]) => Math.abs(a - x) <= 1 && Math.abs(b - y) <= 1);
      const occupied = around.some(([a, b]) => a === x && b === y);
      if (around.length === 3 || (occupied && around.length === 4)) next.push([x, y]);
    }
  }
  return next;
}

const toPoints = (rows) => rows.flatMap((row, y) => Array.from(row, (cell, x) => [x, y, cell])
  .filter(([, , cell]) => cell === 'o').map(([x, y]) => [x, y]));
const key = (cells) => cells.map((cell) => cell.join(',')).sort().join(';');
const shifted = (cells, dx, dy) => cells.map(([x, y]) => [x + dx, y + dy]);

function displacement(from, to) {
  if (from.length !== to.length || !to.length) return null;
  const dx = Math.min(...to.map(([x]) => x)) - Math.min(...from.map(([x]) => x));
  const dy = Math.min(...to.map(([, y]) => y)) - Math.min(...from.map(([, y]) => y));
  return key(shifted(from, dx, dy)) === key(to) ? [dx, dy] : null;
}

function bruteOrbit(rows, limit) {
  const start = toPoints(rows);
  if (!start.length) return null;
  const frames = [start];
  let frame = start;
  for (let p = 1; p <= limit; p++) {
    frame = bruteStep(frame);
    const shift = displacement(start, frame);
    if (shift) return { period: p, shift, frames };
    frames.push(frame);
  }
  return null;
}

function bruteSplit({ frames, shift }) {
  const [dx, dy] = shift;
  const start = frames[0];
  // Fix the first cell in blue to avoid checking the same split twice.
  for (let mask = 1; mask < 2 ** (start.length - 1); mask++) {
    let blue = start.filter((_, i) => i === 0 || !(mask & (1 << (i - 1))));
    let red = start.filter((_, i) => i > 0 && (mask & (1 << (i - 1))));
    const seen = new Set();
    for (let tick = 1; ; tick++) {
      const phase = tick % frames.length;
      blue = bruteStep(blue);
      red = bruteStep(red);
      const union = [...blue, ...red];
      const full = phase ? frames[phase] : shifted(start, dx, dy);
      if (!blue.length || !red.length || new Set(union.map(String)).size !== union.length || key(union) !== key(full)) break;
      if (!phase) {
        blue = shifted(blue, -dx, -dy);
        red = shifted(red, -dx, -dy);
        const partition = [key(blue), key(red)].sort().join('|');
        if (seen.has(partition)) return true;
        seen.add(partition);
      }
    }
  }
  return false;
}

test('independent dense simulation and exhaustive splits agree on small generated cases', async () => {
  api = await import(engine);
  const examples = new Set();
  // Exhaust every 3 x 3 bitmap, then include nearby independent oscillators and their spacings.
  for (let mask = 1; mask < 512; mask++) {
    examples.add(Array.from({ length: 3 }, (_, y) => Array.from({ length: 3 }, (_, x) =>
      mask & (1 << (y * 3 + x)) ? 'o' : '.').join('')).join('/'));
  }
  for (let gap = 0; gap < 10; gap++) {
    examples.add(`ooo${'.'.repeat(gap)}ooo`);
    examples.add(`ooo${'.'.repeat(gap)}oo/...${'.'.repeat(gap)}oo`);
  }
  let accepted = 0;
  let split = 0;
  for (const example of examples) {
    const rows = example.split('/');
    const orbit = bruteOrbit(rows, 6);
    let independent = false;
    if (orbit && orbit.period > 1) {
      independent = bruteSplit(orbit);
      const [dx, dy] = orbit.shift;
      const rules = dx || dy ? { ...spec, kind: 'spaceship', period: orbit.period, dx, dy } : { ...spec, period: orbit.period };
      const actual = judge(rows, rules);
      assert.equal(actual.ok, !independent, `${example}: ${actual.errors}`);
      if (independent) split++;
      else accepted++;
    }
    if (!orbit || orbit.period !== 2 || orbit.shift.some(Boolean)) {
      assert.equal(judge(rows).ok, false, example);
    }
  }
  assert.ok(examples.size >= 300);
  assert.ok(accepted >= 10);
  assert.ok(split >= 10);
});

test('reject malformed, misleading and out-of-spec data', async () => {
  api = await import(engine);
  const bad = [
    ['[]', /object/i], ['{}', /exactly/i], ['{}{}', /trailing/i], [' '.repeat(4097), /bytes/i],
    ['\ufeff{}', /byte order mark/i], ['\u0000', /NUL/i],
    ['{"id":"z004","title":"x","title":"y","rows":["ooo"]}', /duplicate/i],
    ['{"id":"z004","title":"x","\\u0074itle":"y","rows":["ooo"]}', /duplicate/i],
    ['{"__proto__":{}}', /forbidden/i], ['{"constructor":1}', /forbidden/i], ['[[[[]]]]', /nesting/i],
    [data(rows, { spec }), /exactly/i], [data(rows, { id: 'z036' }), /id/i],
    [data(rows, { id: 'z005' }), /file name/i], [data(rows, { id: 'z004\n' }), /id/i],
    ...['', ' ', '<script>', 'https://example.com', 'www.example.com', 'A\n', 'a'.repeat(61),
      '\u202eFoo', 'F\u034foo', '\u3164', '\ud800', ' A', 'A '].map((title) => [data(rows, { title }), /title/i]),
    [data('ooo'), /rows/i], [data([]), /rows/i], [data([12]), /row/i],
    [data(['ooo', '..']), /same width/i], [data(['oo\n']), /only/i],
    [data(['ooO']), /only/i], [data(['...']), /live cell/i], [data(['o'.repeat(33)]), /width/i],
    [data(Array(33).fill('o')), /rows/i],
  ];
  for (const [input, reason] of bad) {
    const result = api.checkPattern(input, { expectedId: 'z004', spec });
    assert.equal(result.ok, false, input.slice(0, 120));
    assert.match(result.errors[0], reason, input.slice(0, 120));
  }
  assert.match(judge(rows, { ...spec, max_width: 2 }).errors[0], /bounding box/i);
  assert.match(judge(rows, { ...spec, max_height: 1 }).errors[0] ?? '', /^$/);
  assert.match(judge(['o', 'o', 'o'], { ...spec, max_height: 2 }).errors[0], /bounding box/i);
  assert.match(judge(rows, { ...spec, max_population: 2 }).errors[0], /starting population/i);
  assert.match(judge(['o']).errors[0], /dies out/i);
  assert.match(judge(['oo', 'oo']).errors[0], /generation 1/i);
  assert.match(judge(rows, { ...spec, period: 4 }).errors[0], /generation 2/i);
  assert.match(judge(['o.o.o']).errors[0], /dies out/i);
  assert.match(judge(['ooo...ooo']).errors[0], /independent/i);
  assert.match(judge(['ooo.ooo']).errors[0], /independent/i);
  assert.match(judge(rows, spec, { workLimit: 0 }).errors[0], /too large to verify/i);
  assert.match(judge(rows, spec, { workLimit: 100 }).errors[0], /too large to verify/i);
  assert.match(judge(rows, spec, { spec: undefined }).errors[0], /base item spec/i);
  assert.match(judge(rows, { ...spec, period: 33 }).errors[0], /base item spec/i);
});

test('orthogonal or diagonal travel must match signed x and y at the first translated return', async () => {
  api = await import(engine);
  const glider = ['.o.', '..o', 'ooo'];
  const ship = { ...spec, kind: 'spaceship', period: 4, dx: 1, dy: 1 };
  assert.equal(judge(glider, ship).ok, true);
  assert.match(judge(glider, { ...ship, dx: -1 }).errors[0], /displacement/i);
  assert.match(judge(glider, { ...ship, period: 8, dx: 2, dy: 2 }).errors[0], /generation 4/i);
  assert.match(judge(glider, { ...spec, period: 4 }).errors[0], /displacement/i);
  assert.match(judge(glider, { ...ship, period: 3 }).errors[0], /generation 3/i);
  assert.match(judge(glider, { ...ship, dx: 0, dy: 0 }).errors[0], /base item spec/i);
});

test('a transient subset dying on its own is part of a recurring object, not a second object', async () => {
  api = await import(engine);
  const lightweight = ['oooo.', 'o...o', 'o....', '.o..o'];
  const rules = { ...spec, kind: 'spaceship', period: 4, dx: -2, dy: 0 };
  const result = judge(lightweight, rules);
  assert.equal(result.ok, true, result.errors[0]);
  const pulsar = [
    '..ooo...ooo..', '.............', 'o....o.o....o', 'o....o.o....o', 'o....o.o....o', '..ooo...ooo..',
    '.............', '..ooo...ooo..', 'o....o.o....o', 'o....o.o....o', 'o....o.o....o', '.............', '..ooo...ooo..',
  ];
  const pulse = judge(pulsar, { ...spec, period: 3 });
  assert.equal(pulse.ok, true, pulse.errors[0]);
});

function raster(points, padding = 0) {
  const left = Math.min(...points.map(([x]) => x));
  const top = Math.min(...points.map(([, y]) => y));
  const width = Math.max(...points.map(([x]) => x)) - left + 1 + 2 * padding;
  const height = Math.max(...points.map(([, y]) => y)) - top + 1 + 2 * padding;
  const live = new Set(points.map(String));
  return Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) =>
    live.has(`${x + left - padding},${y + top - padding}`) ? 'o' : '.').join(''));
}

test('all phases of a common oscillator are verifiable, even when a phase is denser', async () => {
  api = await import(engine);
  const pulse = [
    '..ooo...ooo..', '.............', 'o....o.o....o', 'o....o.o....o', 'o....o.o....o', '..ooo...ooo..',
    '.............', '..ooo...ooo..', 'o....o.o....o', 'o....o.o....o', 'o....o.o....o', '.............', '..ooo...ooo..',
  ];
  const orbit = bruteOrbit(pulse, 3);
  for (const phase of orbit.frames) {
    const result = judge(raster(phase), { ...spec, period: 3 });
    assert.equal(result.ok, true, result.errors[0]);
  }
});

test('every rotation and reflection at every phase, padded and retitled, is still a copy', async (t) => {
  api = await import(engine);
  const glider = ['.o.', '..o', 'ooo'];
  const existing = api.loadExistingKeys(makePatternDirectory(t, seedPatterns));
  const start = bruteOrbit(glider, 4);
  for (const frame of start.frames) {
    for (const transpose of [false, true]) {
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        const grid = raster(frame.map(([x, y]) => [sx * (transpose ? y : x), sy * (transpose ? x : y)]), 2);
        const ship = { ...spec, kind: 'spaceship', period: 4, dx: sx, dy: sy };
        const result = api.checkPattern(data(grid, { title: 'A different title' }), { expectedId: 'z004', spec: ship, existing });
        assert.equal(result.ok, false);
        assert.match(result.errors[0], /copy of patterns\/z003\.json/);
      }
    }
  }
  const toad = ['.ooo', 'ooo.'];
  const distinct = judge(toad, spec, { existing });
  assert.equal(distinct.ok, true, distinct.errors[0]);
  const padded = judge(raster(toPoints(toad), 3), { ...spec, max_width: 4, max_height: 2, max_population: 6 });
  assert.equal(padded.ok, true, padded.errors[0]);
});

test('parallel ships and a nearby still life can be split even without a blank bounding-box gap', async () => {
  api = await import(engine);
  const current = toPoints(['.o.', '..o', 'ooo']);
  const pair = raster([...current, ...shifted(current, 4, 4)]);
  const ship = { ...spec, kind: 'spaceship', period: 4, dx: 1, dy: 1 };
  assert.match(judge(pair, ship).errors[0], /independent/);
  assert.match(judge(['....oo', '....oo', '......', 'ooo...']).errors[0], /independent/);
});

test('the world rejects births outside its working area, without clipping or wrapping', async () => {
  api = await import(engine);
  const rows = [
    'oooooo.ooooo', 'ooooooo.oo..', 'o..o...o.oo.', '..oo.oo.o.oo', 'ooo...oo.o..',
    'oo.o.o.o..oo', '..ooooooo.oo', 'ooo..oo..oo.', 'ooo.ooo.oo.o', 'oooo..o.oo..',
  ];
  let points = toPoints(rows);
  const outside = ([x, y]) => x < -16 || y < -16 || x > 47 || y > 47;
  for (let t = 1; t <= 32; t++) {
    points = bruteStep(points);
    assert.equal(points.some(outside), t === 32);
  }
  assert.match(judge(rows, { ...spec, period: 32 }).errors[0], /generation 32 leaves the working area/i);
});

test('4,096 UTF-8 bytes and an encoded 32 by 32 rectangle are accepted at the inclusive caps', async () => {
  api = await import(engine);
  const example = data(raster(toPoints(['.ooo', 'ooo.']), 0).map((row) => row.padEnd(32, '.'))
    .concat(Array(30).fill('.'.repeat(32))));
  const text = example.padEnd(4096, ' ');
  const result = api.checkPattern(text, { expectedId: 'z004', spec });
  assert.equal(result.ok, true, result.errors[0]);
  assert.equal(result.stats.width, 4);
  assert.equal(result.stats.height, 2);
  assert.match(api.checkPattern(text + ' ', { expectedId: 'z004', spec }).errors[0], /bytes/);
  const multibyte = data(rows, { title: '象'.repeat(60) });
  const extra = multibyte.padEnd(4096, ' ');
  assert.match(api.checkPattern(extra, { expectedId: 'z004', spec }).errors[0], /bytes/);
});

test('the complete example in the format guide passes its real enclosure', async (t) => {
  api = await import(engine);
  const guide = readFileSync('docs/FORMAT.md', 'utf8');
  const example = guide.match(/\x60\x60\x60json\n([\s\S]+?)\n\x60\x60\x60/)[1];
  const existing = api.loadExistingKeys(makePatternDirectory(t, seedPatterns));
  const id = JSON.parse(example).id;
  const result = api.checkPattern(example, { expectedId: id, spec: api.loadSpec('desk/items', id), existing });
  assert.equal(result.ok, true, result.errors[0]);
});
