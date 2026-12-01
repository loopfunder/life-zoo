import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const viewer = new URL('../src/playback.js', import.meta.url);
const specimen = {
  id: 'z003', title: 'Glider', author: 'alice', kind: 'spaceship', period: 2, dx: 1, dy: -1,
  width: 2, height: 2, population: 2, frames: [[[0, 0], [1, 1]], [[0, 1], [1, 0]]],
};

test('playback preserves phase and signed drift across cycle boundaries', async () => {
  const { playbackFrame } = await import(viewer);
  assert.deepEqual(playbackFrame(specimen, 0), specimen.frames[0]);
  assert.deepEqual(playbackFrame(specimen, 1), specimen.frames[1]);
  assert.deepEqual(playbackFrame(specimen, 2), [[1, -1], [2, 0]]);
  assert.deepEqual(playbackFrame(specimen, 4), [[2, -2], [3, -1]]);
});

test('the collection accepts versioned safe shapes, deep links use exact IDs', async () => {
  const { readIndex, selectedId } = await import(viewer);
  assert.deepEqual(readIndex({ version: 1, patterns: [specimen] }), [specimen]);
  assert.throws(() => readIndex({ version: 2, patterns: [specimen] }), /invalid/i);
  assert.throws(() => readIndex({ version: 1, patterns: [{ ...specimen, id: 'z003\n' }] }), /invalid/i);
  assert.throws(() => readIndex({ version: 1, patterns: [{ ...specimen, frames: [[]] }] }), /invalid/i);
  assert.throws(() => readIndex({ version: 1, patterns: [{ ...specimen, frames: [[], []] }] }), /invalid/i);
  assert.throws(() => readIndex({ version: 1, patterns: [specimen, specimen] }), /invalid/i);
  assert.equal(selectedId('#z003', [specimen]), 'z003');
  for (const hash of ['', '#rules', '#z099', '#%7A003', '#Z003']) assert.equal(selectedId(hash, [specimen]), null);
});

test('the site keeps assets relative and provides a visible-reading alternative to canvas', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /href="\.\/src\/style\.css"/);
  assert.match(html, /type="module" src="\.\/src\/main\.js"/);
  assert.match(html, /id="specimen-title" tabindex="-1"/);
  assert.match(html, /<canvas[^>]*aria-hidden="true"/);
  assert.match(html, /<details[^>]*id="coordinates"/);
  assert.match(html, /aria-live="polite"/);
});
