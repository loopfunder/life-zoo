import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadSpec, checkPattern } from '../tools/desk-check/pattern.mjs';

const read = path => readFileSync(path, 'utf8');
test('publication honors only an exact archived file while new adds always face the slot limits', () => {
  const id = 'z001', text = read('patterns/z001.json');
  assert.ok(checkPattern(text, { spec: loadSpec('desk/items', id, {publishedText: text}) }).ok);
  assert.match(checkPattern(text, { spec: loadSpec('desk/items', id) }).errors[0], /peak/);
  assert.match(checkPattern(text, { spec: loadSpec('desk/items', id, {publishedText: text + ' '}) }).errors[0], /peak/);
});

for (const [tier, passing, lazy, reason] of [
  ['starter', 'z008', 'z008', /3 peak live cells.*6 \(add 3\)/],
  ['standard', 'z016', 'z035', /3 changing lattice sites.*6 \(add 3\)/],
  ['showcase', 'z024', 'z002', /16 peak live cells.*22 \(add 6\)/],
]) {
  test(`${tier} teaching witnesses clear the target and expose an underdeveloped orbit`, () => {
    const spec = loadSpec('desk/items', passing);
    const text = read(`test/fixtures/orbits/${passing}.json`);
    const result = checkPattern(text, { expectedId: passing, spec, existing: calibrationPeers() });
    assert.ok(result.ok, result.errors[0]);
    const short = read(`test/fixtures/orbits/lazy-${lazy}.json`);
    const limits = loadSpec('desk/items', lazy);
    const { quality, ...original } = limits;
    assert.deepEqual(quality, spec.quality);
    assert.ok(checkPattern(short, { expectedId: lazy, spec: original }).ok);
    assert.match(checkPattern(short, { expectedId: lazy, spec: limits }).errors[0], reason);
  });
}

import { parsePattern } from '../tools/desk-check/pattern.mjs';
import { symmetryKey, makeBudget } from '../tools/desk-check/lib/life.mjs';

function calibrationPeers(skip) {
  const peers = new Map();
  for (const [id, rows] of Object.entries(JSON.parse(read('test/fixtures/orbits/reference-starts.json')))) {
    if (id === skip) continue;
    const {start} = parsePattern(JSON.stringify({id, title:'Archive', rows}));
    peers.set(symmetryKey(start, makeBudget(12_000_000)), id + '.json');
  }
  return peers;
}

test('the three current teaching seeds clear their actual limits against a fixed calibration collection', () => {
  for (const id of ['z034','z035','z002']) {
    const result = checkPattern(read(`patterns/${id}.json`), {
      expectedId: id, spec: loadSpec('desk/items', id), existing: calibrationPeers(id),
    });
    assert.ok(result.ok, result.errors[0]);
  }
});

test('a one-cell rotor edit is too close from either direction, including a reflected alternate phase', () => {
  const { reference, candidate, spec } = JSON.parse(read('test/fixtures/orbits/near-pair.json'));
  const limits = {...spec, quality: loadSpec('desk/items','z034').quality};
  for (const [draft, neighbour] of [[reference, candidate], [candidate, reference]]) {
    const key = symmetryKey(parsePattern(JSON.stringify(neighbour)).start, makeBudget(12_000_000));
    const existing = new Map([[key, neighbour.id + '.json']]);
    const proof = checkPattern(JSON.stringify(draft), {spec: limits, includeFrames: true});
    assert.ok(proof.ok, proof.errors[0]);
    for (const frame of proof.frames) {
      const left = Math.min(...frame.map(([x]) => x));
      const top = Math.min(...frame.map(([,y]) => y));
      const width = Math.max(...frame.map(([x]) => x)) - left + 1;
      const height = Math.max(...frame.map(([,y]) => y)) - top + 1;
      const rows = Array.from({length: height}, () => Array(width).fill('.'));
      for (const [x,y] of frame) rows[y - top][width - 1 - (x - left)] = 'o';
      const text = JSON.stringify({...draft, rows: rows.map(row => row.join(''))});
      const result = checkPattern(text, {spec: limits, existing});
      assert.match(result.errors[0], /distance.*2\.38%.*14%.*11\.62/);
    }
  }
});
