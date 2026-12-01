// Specification oracle. Coordinates remain signed pairs throughout. No solver,
// frame, canonicalisation or partition helpers are shared with the checker.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { orbit, encode } from '../tools/desk-check/lib/life.mjs';
import { evaluateGate, parseNameStatusZ } from '../tools/desk-check/gate.mjs';
import { checkPattern, loadExistingKeys, readText } from '../tools/desk-check/pattern.mjs';

const limits = { max_width: 32, max_height: 32, max_population: 256 };
function target(period, dx = 0, dy = 0) {
  return dx || dy ? { ...limits, kind: 'spaceship', period, dx, dy }
    : { ...limits, kind: 'oscillator', period };
}
function points(rows) {
  return rows.flatMap((row, y) => Array.from(row, (ch, x) => ch === 'o' ? [x, y] : null).filter(Boolean));
}
function box(cells) {
  const xs = cells.map(([x]) => x);
  const ys = cells.map(([, y]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
function shift(cells, dx, dy) {
  return cells.map(([x, y]) => [x + dx, y + dy]);
}
function signature(cells) {
  return cells.map(pair => pair.join(',')).sort().join(';');
}
function crop(cells) {
  const [x, y] = box(cells);
  return shift(cells, -x, -y);
}
function render(cells) {
  const [, , right, bottom] = box(cells);
  const rows = Array.from({ length: bottom + 1 }, () => Array(right + 1).fill('.'));
  for (const [x, y] of cells) rows[y][x] = 'o';
  return rows.map(row => row.join(''));
}
// Pad the live rectangle and inspect all nine sites at every output cell,
// counting the centre as well. A live centre with total four also survives.
function evolve(cells) {
  if (!cells.length) return [];
  const [left, top, right, bottom] = box(cells);
  const at = new Set(cells.map(String));
  const next = [];
  for (let y = top - 1; y <= bottom + 1; y++) {
    for (let x = left - 1; x <= right + 1; x++) {
      let total = 0;
      for (let j = y - 1; j <= y + 1; j++) {
        for (let i = x - 1; i <= x + 1; i++) total += Number(at.has([i, j].toString()));
      }
      if (total === 3 || (total === 4 && at.has([x, y].toString()))) next.push([x, y]);
    }
  }
  return next;
}
function orient(cells, n) {
  return cells.map(([x, y]) => {
    if (n >= 4) x = -x;
    for (let k = 0; k < n % 4; k++) [x, y] = [-y, x];
    return [x, y];
  });
}
// Enumerate all labelled bipartitions of the first phase, fixing cell 0.
// A phase-zero split suffices because any permanent split reaches it.
// Equality of sorted multisets tests coverage, disjointness and extra births.
function separable(frames, dx, dy) {
  const initial = frames[0];
  assert.ok(initial.length <= 12, 'oracle enumeration is restricted to small patterns');
  const goals = frames.map(signature);
  for (let mask = 1; mask < 2 ** (initial.length - 1); mask++) {
    let a = [], b = [];
    initial.forEach((site, i) => (i && (mask & (2 ** (i - 1))) ? b : a).push(site));
    const seen = new Set();
    for (let tick = 0; ; tick++) {
      const phase = tick % frames.length;
      const state = phase + '/' + signature(a);
      if (seen.has(state)) return true;
      seen.add(state);
      a = evolve(a);
      b = evolve(b);
      if (!a.length || !b.length) break;
      const nextPhase = (phase + 1) % frames.length;
      if (nextPhase === 0) {
        a = shift(a, -dx, -dy);
        b = shift(b, -dx, -dy);
      }
      if (signature([...a, ...b]) !== goals[nextPhase]) break;
    }
  }
  return false;
}
function independent(rows, spec, baseStarts) {
  const cells = points(rows);
  if (!cells.length || cells.length > spec.max_population) return 'reject';
  const initial = crop(cells);
  const [, , right, bottom] = box(initial);
  if (right >= spec.max_width || bottom >= spec.max_height) return 'reject';
  const start = signature(initial);
  const frames = [initial];
  for (let tick = 1; tick <= spec.period; tick++) {
    const next = evolve(frames.at(-1));
    if (!next.length) return 'reject';
    const [x, y, r, b] = box(next);
    if (x < -16 || y < -16 || r > 47 || b > 47) return 'reject';
    if (signature(shift(next, -x, -y)) === start) {
      if (tick !== spec.period || x !== (spec.dx ?? 0) || y !== (spec.dy ?? 0)) return 'reject';
      for (const base of baseStarts) {
        const wanted = signature(crop(base));
        for (const frame of frames) {
          if (frame.length !== base.length) continue;
          for (let n = 0; n < 8; n++) {
            if (signature(crop(orient(frame, n))) === wanted) return 'copy';
          }
        }
      }
      return separable(frames, x, y) ? 'split' : 'accept';
    }
    frames.push(next);
  }
  return 'reject';
}

const seeds = ['z001', 'z002', 'z003'].map(id => points(JSON.parse(readFileSync(`patterns/${id}.json`)).rows));
const seedKeys = new Map([...loadExistingKeys('patterns')].filter(([, file]) => /^z00[123]\.json$/.test(file)));
function compare(rows, spec, withSeeds = false) {
  const expected = independent(rows, spec, withSeeds ? seeds : []);
  const result = checkPattern(JSON.stringify({ id: 'z004', title: 'Oracle case', rows }), {
    expectedId: 'z004', spec, existing: withSeeds ? seedKeys : undefined,
  });
  const reason = result.errors[0] ?? '';
  const actual = result.ok ? 'accept' : reason.includes('copy of') ? 'copy'
    : reason.includes('splits into') ? 'split' : 'reject';
  assert.equal(actual, expected, JSON.stringify({ rows, spec, withSeeds, reason }));
  return actual;
}
test('all 512 binary 3 by 3 boards at periods two and four', () => {
  let accepted = 0;
  for (let mask = 0; mask < 512; mask++) {
    const rows = Array.from({ length: 3 }, (_, y) =>
      Array.from({ length: 3 }, (_, x) => mask & (1 << (3 * y + x)) ? 'o' : '.').join(''));
    for (const spec of [target(2), target(4, 1, 1)]) {
      if (compare(rows, spec) === 'accept') accepted++;
    }
  }
  assert.ok(accepted > 0);
});

test('matched and mismatched targets, padding and all orientations at every seed phase', () => {
  const examples = [
    [seeds[0], 2, 0, 0], [seeds[1], 3, 0, 0], [seeds[2], 4, 1, 1],
    [points(['..o.', 'o..o', 'o..o', '.o..']), 2, 0, 0],
  ];
  for (const [start, period, dx, dy] of examples) {
    let phase = start;
    for (let t = 0; t < period; t++) {
      for (let n = 0; n < 8; n++) {
        const [[sx, sy]] = orient([[dx, dy]], n);
        const rows = render(shift(crop(orient(phase, n)), 2 + t, 1 + n));
        const expected = seeds.includes(start) ? 'copy' : 'accept';
        assert.equal(compare(rows, target(period, sx, sy), true), expected);
        assert.equal(compare(rows, target(period * 2, sx * 2, sy * 2), true), 'reject');
        if (dx || dy) {
          assert.equal(compare(rows, target(period, -sx, -sy)), 'reject');
          assert.equal(compare(rows, target(period, sx, sy)), 'accept');
        }
      }
      phase = evolve(phase);
    }
  }
});

test('separate moving and stationary components with overlapping and distant neighbourhoods', () => {
  for (const [p, shape, dx, dy] of [[2, seeds[0], 0, 0], [4, seeds[2], 1, 1]]) {
    for (const gap of [3, 4, 5, 6, 7]) {
      const rows = render([...shape, ...shift(shape, gap, 1)]);
      const decision = compare(rows, target(p, dx, dy));
      if (gap >= 6) assert.equal(decision, 'split');
    }
  }
  assert.equal(compare(['ooo...oo', '......oo'], target(2)), 'split');
});

function directory(t) {
  const dir = mkdtempSync(join(process.cwd(), '.test-zoo-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const textFor = (fields = {}) => JSON.stringify({ id: 'z004', title: 'A', rows: ['ooo'], ...fields });
const check = (text, spec = target(2), opts = {}) => checkPattern(text, { expectedId: 'z004', spec, ...opts });

test('local slot accepts ordinary non-executable permissions and rejects a tracked executable', t => {
  const root = directory(t);
  cpSync('tools/desk-check', join(root, 'tools/desk-check'), { recursive: true });
  cpSync('desk', join(root, 'desk'), { recursive: true });
  mkdirSync(join(root, 'patterns'));
  const file = join(root, 'patterns/z004.json');
  writeFileSync(file, textFor({ rows: ['..o.', 'o..o', 'o..o', '.o..'] }));
  const run = () => spawnSync(process.execPath, ['tools/desk-check/local.mjs', 'patterns/z004.json'],
    { cwd: root, encoding: 'utf8', timeout: 20_000 });
  chmodSync(file, 0o600);
  assert.equal(run().status, 0);
  chmodSync(file, 0o755);
  const result = run();
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /executable|100644/);
});

test('change-list processing has a bounded read before tokenisation', t => {
  const root = directory(t);
  const list = join(root, 'changes');
  const over = 'A\0' + 'a'.repeat(201) + '\0';
  const longest = 'a'.repeat(200);
  assert.deepEqual(parseNameStatusZ('A\0' + longest + '\0'), [{ status: 'A', path: longest }]);
  assert.throws(() => parseNameStatusZ(over), /too large|too long/);
  writeFileSync(list, over);
  truncateSync(list, 1 << 20);
  const result = spawnSync(process.execPath, ['tools/desk-check/gate.mjs', '--repo', root,
    '--name-status', list, '--project', 'desk/project.json', '--out', root], { encoding: 'utf8', timeout: 20_000 });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /change list.*too (large|long)/);
});

test('an invalid work allowance cannot disable accounting', () => {
  assert.equal(check(textFor(), target(2), { workLimit: NaN }).ok, false);
});

test('the workflow checks that fetched parents match the event before using the change list', () => {
  const workflow = readFileSync('.github/workflows/desk-check.yml', 'utf8');
  const diff = workflow.indexOf('diff --name-status');
  for (const [side, parent] of [['base', 1], ['head', 2]]) {
    const name = side.toUpperCase() + '_SHA';
    assert.ok(workflow.includes(name + ': ${{ github.event.pull_request.' + side + '.sha }}'));
    const comparison = workflow.split('\n').find(line => line.includes('HEAD^' + parent) &&
      line.includes('$' + name) && line.includes('!='));
    assert.ok(comparison && workflow.indexOf(comparison) < diff, name);
  }
});

test('UTF-8 bytes, JSON depth, keys, tokens and file sizes at the reader and parser', t => {
  const root = directory(t);
  const file = join(root, 'data.json');
  const valid = textFor({ title: '界' });
  for (const count of [4095, 4096, 4097]) {
    writeFileSync(file, valid + ' '.repeat(count - Buffer.byteLength(valid)));
    if (count <= 4096) assert.ok(check(readText(file)).ok);
    else assert.throws(() => readText(file), /4096 bytes/);
  }
  truncateSync(file, 64 * 1024 * 1024);
  assert.throws(() => readText(file), /4096 bytes/);
  for (const bytes of [Buffer.from([0xf0, 0x9f, 0x92]), Buffer.from([0x80]), Buffer.from([0xc0, 0xaf]),
    Buffer.from([0xed, 0xa0, 0x80]), Buffer.from('\ufeff' + valid), Buffer.from(valid + '\0')]) {
    writeFileSync(file, bytes);
    assert.throws(() => readText(file), /UTF-8|byte order mark|NUL/);
  }
  assert.ok(check(valid.replace('"title"', '"ti\\u0074le"') + '\r\n\t').ok);
  for (const raw of [
    '', 'null', '[]', '{}', valid + 'x', valid.slice(0, -1) + ',}', valid + valid,
    '['.repeat(2048) + ']'.repeat(2048), textFor({ rows: [['ooo']] }),
    valid.replace('"title"', '"ti\\u0074le":"two","title"'), textFor({ extra: 0 }),
    ...['__proto__', 'constructor', 'prototype'].map(name => valid.replace('"title"', JSON.stringify(name))),
    ...['01', 'NaN', '-Infinity', '1e400', '1.', '1e', '0x00'].map(num => valid.replace('"界"', num)),
    valid.replace('"界"', '"\\u12g4"'), valid.replace('"界"', '"\\q"'), valid.replace('界', '\n'),
  ]) assert.equal(check(raw).ok, false, raw.slice(0, 70));
});

test('titles count Unicode code points and rows have inclusive encoded and cropped caps', () => {
  for (const title of ['3', '猫', 'A\u0301', 'A B', "L'oiseau", 'L’oiseau', '一-二', '𐐀'.repeat(59), '𐐀'.repeat(60)]) {
    assert.equal(check(textFor({ title })).ok, true, title);
  }
  for (const title of [null, '', ' ', '-', '\u0301', ' A', 'A ', 'A\u00a0B', 'A\u034fB',
    'A\ufe0f', 'A\u200dB', 'A\nB', 'A/B', 'A<B', '𐐀'.repeat(61), '\ud800']) {
    assert.equal(check(textFor({ title })).ok, false);
  }
  for (const rows of [['ooo'], ['o', 'o', 'o'], ['.'.repeat(29) + 'ooo'],
    [...Array(31).fill('...'), 'ooo'], [...Array(31).fill('.'.repeat(32)), '.'.repeat(29) + 'ooo']]) {
    const result = check(textFor({ rows }));
    assert.ok(result.ok);
    assert.equal(result.stats.population, 3);
    assert.equal(result.stats.width * result.stats.height, 3);
  }
  for (const rows of [null, [], [''], ['...'], ['ooo', 'oo'], [123], ['ooo', null], ['Oo.'], ['o○.'],
    ['oo\n'], ['o'.repeat(33)], Array(33).fill('o')]) assert.equal(check(textFor({ rows })).ok, false);
  for (const id of ['z000', 'z034', 'Z004', 4, 'z005', 'z004 ']) assert.equal(check(textFor({ id })).ok, false);
  for (const id of ['z001', 'z033']) assert.ok(check(textFor({ id }), target(2), { expectedId: id }).ok);
});

test('trusted item bounds, initial population and displacement are inclusive', () => {
  const rows = ['..o.', 'o..o', 'o..o', '.o..'];
  const spec = { ...target(2), max_width: 4, max_height: 4, max_population: 6 };
  assert.ok(check(textFor({ rows }), spec).ok);
  for (const field of ['max_width', 'max_height', 'max_population']) {
    assert.equal(check(textFor({ rows }), { ...spec, [field]: spec[field] - 1 }).ok, false);
    assert.equal(check(textFor({ rows }), { ...spec, [field]: spec[field] + 1 }).ok, true);
    for (const value of [0, 0.5, field === 'max_population' ? 257 : 33]) {
      assert.match(check(textFor(), { ...spec, [field]: value }).errors[0], /base item spec/);
    }
  }
  for (const count of [255, 256, 257]) {
    const dense = Array.from({ length: 9 }, (_, y) =>
      Array.from({ length: 32 }, (_, x) => 32 * y + x < count ? 'o' : '.').join(''));
    const error = check(textFor({ rows: dense })).errors[0];
    if (count === 257) assert.match(error, /starting population/);
    else assert.match(error, /generation/); // reaches simulation
  }
  assert.match(check(textFor({ rows: ['o'] }), { ...spec, max_population: 1 }).errors[0], /dies/);
  for (const period of [1, 33, 2.5]) assert.match(check(textFor(), target(period)).errors[0], /base item spec/);
  for (const sign of [-1, 1]) {
    for (const [x, y] of [[32, 0], [0, 32], [32, 32]]) {
      assert.match(check(textFor(), target(32, sign*x, sign*y)).errors[0], /first return/);
      assert.match(check(textFor(), target(32, sign*(x+1), sign*(y+1))).errors[0], /base item spec/);
    }
  }
  for (const invalid of [{ ...spec, dx: 0 }, { ...spec, kind: 'spaceship', dx: 0, dy: 0 }]) {
    assert.match(check(textFor(), invalid).errors[0], /base item spec/);
  }
});

test('edge births on all four inclusive world boundaries and just beyond them', () => {
  // Direct orbit-level fixtures put a blinker at each edge independently of
  // file cropping. Both its intermediate phase and its return are checked.
  for (const transpose of [false, true]) {
    for (const [center, valid] of [[-16, false], [-15, true], [46, true], [47, false]]) {
      const start = new Set([-1, 0, 1].map(i => transpose ? encode(center, i) : encode(i, center)));
      const run = () => orbit(start, target(2), () => {});
      if (valid) assert.equal(run().frames.length, 2);
      else assert.throws(run, /generation 1 leaves/);
    }
  }
});

test('one unit below the required proof budget rejects and the exact budget accepts', () => {
  let lo = 0;
  let hi = 12000000;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (check(textFor(), target(2), { workLimit: mid }).ok) hi = mid;
    else lo = mid;
  }
  assert.match(check(textFor(), target(2), { workLimit: lo }).errors[0], /too large to verify/);
  assert.ok(check(textFor(), target(2), { workLimit: hi }).ok);
});

test('small accepted animals of periods 3, 4 and 15 agree through every reported frame', () => {
  const samples = [
    [['.....o..', 'oooo...o', '...o...o', '.......o', '....o...', '.....oo.'], target(3)],
    [['oooo.', 'o...o', 'o....', '.o..o'], target(4, -2, 0)],
    [['.o.', '.o.', 'o.o', '.o.', '.o.', '.o.', '.o.', 'o.o', '.o.', '.o.'], target(15)],
  ];
  for (const [rows, spec] of samples) {
    assert.equal(compare(rows, spec, true), 'accept');
    let phase = crop(points(rows));
    const result = check(textFor({ rows }), spec, { includeFrames: true, existing: seedKeys });
    assert.equal(result.frames.length, spec.period);
    for (const frame of result.frames) {
      assert.equal(signature(frame), signature(phase));
      phase = evolve(phase);
    }
    assert.equal(signature(phase), signature(shift(crop(points(rows)), spec.dx ?? 0, spec.dy ?? 0)));
  }
});

test('PR data acquisition omits oversized blobs and the gate cannot fetch omitted content', () => {
  const workflow = readFileSync('.github/workflows/desk-check.yml', 'utf8');
  const acquisition = workflow.slice(workflow.indexOf('- name: Fetch the pull request'), workflow.indexOf('- name: Gate ('));
  const gate = workflow.slice(workflow.indexOf('- name: Gate ('), workflow.indexOf('- name: Check the pattern'));
  assert.match(acquisition, /timeout --signal=KILL 20s git .* fetch [^\n]*--filter=blob:limit=4097 /);
  assert.match(acquisition, /diff --name-status[^\n]*\| head -c 204 /);
  assert.match(gate, /GIT_NO_LAZY_FETCH: '1'/);
  assert.match(gate, /GIT_ALLOW_PROTOCOL: ''/);
});

test('an unavailable blob yields a size diagnostic without reading its contents', () => {
  const project = JSON.parse(readFileSync('desk/project.json'));
  const result = evaluateGate({
    project, nameStatus: 'A\0patterns/z004.json\0', title: 'z004',
    git: {
      entryAt: () => ({ mode: '100644', type: 'blob', oid: 'fixture' }),
      existsOnBase: () => false,
      size: () => { throw Error('object unavailable'); },
      read: () => assert.fail('must stop at size lookup'),
    },
  });
  assert.equal(result.ok, false);
  assert.match(result.reason, /4096 bytes/);
});

test('all 33 trusted starts can be compared and an over-population base file fails closed', t => {
  const root = directory(t);
  for (let i = 1; i <= 33; i++) {
    const id = 'z' + String(i).padStart(3, '0');
    const rows = i === 33 ? ['ooo'] : ['o'.padEnd(i, '.') + (i < 32 ? 'o' : '')];
    writeFileSync(join(root, id + '.json'), textFor({ id, rows }));
  }
  const existing = loadExistingKeys(root);
  assert.equal(existing.size, 33);
  assert.match(check(textFor(), target(2), { existing }).errors[0], /copy of patterns\/z033/);
  writeFileSync(join(root, 'z033.json'), textFor({ id: 'z033', rows: Array(9).fill('o'.repeat(32)) }));
  assert.throws(() => loadExistingKeys(root), /could not verify merged pattern z033/);
});
