import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { buildAllItems } from '../make-items.mjs';
import { IDS, checkPattern, loadExistingKeys, loadSpec, parsePattern } from '../pattern.mjs';
import { makeBudget, symmetryKey } from '../lib/life.mjs';
import { loadProject, matchSlot, isProtected } from '../lib/common.mjs';
import { makePatternDirectory, seedPatterns } from '../../test-fixtures/patterns.mjs';

test('the 33 generated enclosures match the desk contract and production gate', () => {
  const project = loadProject('desk/project.json');
  const items = buildAllItems();
  assert.equal(project.slug, 'life-zoo');
  assert.equal(project.slots[0].max_bytes, 4096);
  assert.deepEqual(readdirSync('desk/items').sort(), IDS.map((id) => `${id}.json`));
  assert.deepEqual(items.map(({ item_id }) => item_id), IDS);
  for (const [index, item] of items.entries()) {
    const id = IDS[index];
    assert.deepEqual(JSON.parse(readFileSync(`desk/items/${id}.json`, 'utf8')), item);
    assert.equal(item.slot_path, `patterns/${id}.json`);
    assert.equal(matchSlot(project, item.slot_path)?.itemId, id);
    assert.equal(item.points, index < 3 ? 10 : 10 * (1 + Math.floor((index - 3) / 10)));
    assert.equal(item.check_kind, 'auto');
    assert.deepEqual(item.depends_on, []);
    for (const key of ['title', 'brief', 'acceptance']) assert.ok(item[key].trim());
    assert.deepEqual(loadSpec('desk/items', id), item.spec);
  }
  for (const path of ['tools/desk-check/pattern.mjs', 'desk/items/z004.json', 'patterns/index.json', 'LICENSE-PATTERNS']) {
    assert.ok(isProtected(project, path), path);
  }
  for (const path of ['patterns/z000.json', 'patterns/z034.json', 'patterns/z004.json.txt', 'unlisted/z004.json']) {
    assert.equal(matchSlot(project, path), null, path);
  }
});

test('desk vocabulary uses the exact project vocabulary and size limits', () => {
  const words = JSON.parse(readFileSync('desk/words.json', 'utf8'));
  assert.deepEqual(Object.keys(words).sort(), ['built_many','built_one','item_many','item_one','site_label','slug','summary','title','whole_name']);
  assert.equal(words.slug, 'life-zoo');
  assert.equal(words.item_one, 'enclosure');
  assert.equal(words.built_one, 'pattern');
  assert.equal(words.whole_name, 'zoo');
  assert.equal(words.site_label, 'Visit the zoo');
  assert.match(words.summary, /^[^.]+\. [^.]+\.$/);
  for (const [key, value] of Object.entries(words)) {
    if (key !== 'summary') assert.match(value, new RegExp(`^[A-Za-z0-9 -]{1,${key === 'site_label' ? 40 : 30}}$`));
  }
});

test('each shipped pattern passes its enclosure and is distinct from the rest of the collection', () => {
  const files = new Set(readdirSync('patterns'));
  for (const id of IDS) {
    const name = `${id}.json`;
    if (!files.has(name)) continue;
    const existing = loadExistingKeys('patterns', { skipName: name });
    const spec = loadSpec('desk/items', id);
    const result = checkPattern(readFileSync(`patterns/${name}`, 'utf8'), { expectedId: id, spec, existing });
    assert.equal(result.ok, true, `${name}: ${result.errors[0]}`);
  }
});

test('all 30 optional local witnesses can coexist, with their exact base item limits', { skip: !existsSync('witnesses/z004.json') && 'local witness files are excluded from checkout' }, (t) => {
  const existing = loadExistingKeys(makePatternDirectory(t, seedPatterns));
  for (const id of IDS.slice(3)) {
    const name = `${id}.json`;
    const text = readFileSync(`witnesses/${name}`, 'utf8');
    const result = checkPattern(text, { expectedId: id, spec: loadSpec('desk/items', id), existing });
    assert.equal(result.ok, true, `${id}: ${result.errors[0]}`);
    existing.set(symmetryKey(parsePattern(text, id).start, makeBudget(100_000)), name);
  }
});
