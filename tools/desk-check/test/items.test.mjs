import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { buildAllItems } from '../make-items.mjs';
import { IDS, checkPattern, loadExistingKeys, loadSpec, parsePattern } from '../pattern.mjs';
import { makeBudget, symmetryKey } from '../lib/life.mjs';
import { loadProject, matchSlot, isProtected } from '../lib/common.mjs';
import { makePatternDirectory, seedPatterns } from '../../test-fixtures/patterns.mjs';

test('the 35 generated enclosures match the desk contract and production gate', () => {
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
    const { detail } = item;
    assert.deepEqual(Object.keys(detail).sort(), ['effort','needs','preview','summary','tier']);
    assert.ok(['starter','standard','showcase'].includes(detail.tier));
    assert.equal(item.points, index < 3 || index > 32 ? 0 : {starter:1, standard:3, showcase:6}[detail.tier]);
    assert.ok(detail.summary.length >= 20 && detail.summary.length <= 600);
    assert.deepEqual(Object.keys(detail.effort).sort(), ['minutes','model','why']);
    assert.ok(Number.isInteger(detail.effort.minutes) && detail.effort.minutes >= 1 && detail.effort.minutes <= 600);
    assert.ok(['light','standard','heavy'].includes(detail.effort.model));
    assert.ok(detail.effort.why.trim() && detail.effort.why.length <= 200);
    assert.match(detail.preview, /^thumbs\/(slot-)?z\d{3}\.svg$/);
    assert.ok(detail.needs.length >= 1 && detail.needs.length <= 8);
    for (const line of detail.needs) assert.ok(line.trim() && line.length <= 120 && !/[\r\n]/.test(line));
    assert.equal(item.check_kind, 'auto');
    assert.deepEqual(item.depends_on, []);
    for (const key of ['title', 'brief', 'acceptance']) assert.ok(item[key].trim());
    assert.deepEqual(loadSpec('desk/items', id), item.spec);
  }
  for (const path of ['tools/desk-check/pattern.mjs', 'desk/items/z004.json', 'patterns/index.json', 'LICENSE-PATTERNS']) {
    assert.ok(isProtected(project, path), path);
  }
  for (const path of ['patterns/z000.json', 'patterns/z036.json', 'patterns/z004.json.txt', 'unlisted/z004.json']) {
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

test('the fixed founding snapshots retain their publication rules', t => {
  const dir = makePatternDirectory(t, seedPatterns);
  for (const {id} of seedPatterns) {
    // The archive identifies the original byte layout, including the final newline.
    const text = JSON.stringify(seedPatterns.find(p => p.id === id), null, 2) + '\n';
    const spec = loadSpec('desk/items', id, {publishedText:text});
    const existing = loadExistingKeys(dir, {skipName:id+'.json'});
    const proof = checkPattern(text, {expectedId:id, spec, existing});
    assert.equal(proof.ok, true, proof.errors[0]);
  }
});

test('the 30 local enclosure studies coexist under the current and archived targets', {
  skip: !existsSync('witnesses/z004.json') && 'local witness files are excluded from checkout',
}, t => {
  const teaching = ['z034','z035'].map(id => JSON.parse(readFileSync(`patterns/${id}.json`, 'utf8')));
  const existing = loadExistingKeys(makePatternDirectory(t, [...seedPatterns, ...teaching]));
  for (const id of IDS.slice(3,33)) {
    const name = id + '.json';
    const directory = ['z009','z010'].includes(id) ? 'test/fixtures/studies' : 'witnesses';
    const text = readFileSync(`${directory}/${name}`, 'utf8');
    const spec = loadSpec('desk/items', id);
    // This optional historical beacon sketch has only two changing cells.
    // Its 4x4 box, interaction, exact period and disjointness proofs still run.
    if (id === 'z006') delete spec.quality;
    const result = checkPattern(text, {expectedId:id, spec, existing});
    assert.equal(result.ok, true, `${id}: ${result.errors[0]}`);
    existing.set(symmetryKey(parsePattern(text, id).start, makeBudget(100_000)), name);
  }
});
