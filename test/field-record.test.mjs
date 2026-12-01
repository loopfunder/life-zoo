import assert from 'node:assert/strict';
import test from 'node:test';
import { phaseLedger, observation } from '../src/playback.js';
import { withEnclosures } from '../tools/registry/registry-format.mjs';

test('a travelling specimen measures the closing step at its translated position', () => {
  const ship = {
    kind: 'spaceship', dx: 1, dy: 1, period: 4,
    frames: [
      [[1,0], [2,1], [0,2], [1,2], [2,2]], [[0,1], [2,1], [1,2], [2,2], [1,3]],
      [[0,2], [2,2], [2,1], [1,3], [2,3]], [[1,1], [1,3], [3,2], [2,3], [2,2]],
    ],
  };
  const ledger = phaseLedger(ship);
  assert.deepEqual(ledger.map(({ live, born, died }) => [live, born, died]), Array(4).fill([5, 2, 2]));
  assert.match(observation(ship, ledger), /5 live cells/);
  assert.match(observation(ship, ledger), /1 column right and 1 row down/);
});

test('accepted, open and reserved enclosures have distinct publication states', () => {
  const items = ['z001', 'z004', 'z018'].map(id => ({
    item_id: id, title: id, detail: { tier: 'standard', preview: `thumbs/slot-${id}.svg` },
  }));
  const index = withEnclosures({ patterns: [{ id: 'z004' }] }, items, ['z001']);
  assert.deepEqual(index.patterns.map(p => [p.id, p.preview, p.tier]), [['z004', 'thumbs/z004.svg', 'standard']]);
  assert.deepEqual(index.open.map(p => p.id), ['z018']);
  assert.equal(index.open[0].preview, 'thumbs/slot-z018.svg');
});
