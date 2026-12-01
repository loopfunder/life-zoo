import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { evaluateGate } from '../gate.mjs';
import { loadProject } from '../lib/common.mjs';

const project = loadProject('desk/project.json');
const id = 'z004';
const path = `patterns/${id}.json`;
const good = Buffer.from(JSON.stringify({ id, title: 'Test fixture', rows: ['..o.', 'o..o', 'o..o', '.o..'] }));
const spec = JSON.parse(readFileSync('desk/items/z004.json', 'utf8'));
const invoke = (tool, ...args) => spawnSync(process.execPath, [`tools/desk-check/${tool}.mjs`, ...args], { encoding: 'utf8' });

function fixture(t) {
  const out = mkdtempSync(join(tmpdir(), 'life-zoo-handoff-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const base = join(out, 'base');
  const specs = join(out, 'specs');
  const gate = join(out, 'gate.json');
  const final = () => invoke('final', '--out', out, '--stage', 'pattern');
  const runStage = () => invoke('pattern', '--gate', gate, '--out', out, '--specs', specs, '--existing', base);
  mkdirSync(base);
  mkdirSync(specs);
  writeFileSync(join(specs, `${id}.json`), JSON.stringify(spec));
  return { out, base, specs, gate, final, runStage };
}

test('production slot add passes the gate decision, stages a fixed data file and reaches final', (t) => {
  const ctx = fixture(t);
  const r = evaluateGate({
    project, nameStatus: `A\0${path}\0`, title: id,
    git: {
      entryAt: () => ({ mode: '100644', type: 'blob', oid: 'candidate' }),
      existsOnBase: () => false, size: () => good.length, read: () => good,
    },
  });
  assert.equal(r.ok, true, r.reason);
  writeFileSync(ctx.gate, JSON.stringify({ kind: r.kind, path: r.path, item_id: r.itemId, file: 'submission.json' }));
  writeFileSync(join(ctx.out, 'submission.json'), r.bytes);
  assert.equal(ctx.final().status, 1);
  const checked = ctx.runStage();
  assert.equal(checked.status, 0, checked.stdout);
  assert.match(checked.stdout, /^ACCEPTED: z004 \(oscillator, period 2,/);
  assert.equal(ctx.final().status, 0);
  const verdict = JSON.parse(readFileSync(join(ctx.out, 'verdict.json')));
  assert.equal(verdict.stats.population, 6);
});

test('the staged file cannot choose its own spec, copy past base, or bypass final', (t) => {
  const ctx = fixture(t);
  const gate = { kind: 'add', path, item_id: id, file: 'submission.json' };
  writeFileSync(ctx.gate, JSON.stringify(gate));
  writeFileSync(join(ctx.out, 'submission.json'), good);
  writeFileSync(join(ctx.specs, `${id}.json`), JSON.stringify({ ...spec, spec: { ...spec.spec, period: 4 } }));
  assert.match(ctx.runStage().stdout, /first return up to translation is at generation 2/);
  assert.equal(ctx.final().status, 1);
  writeFileSync(join(ctx.specs, `${id}.json`), '{}');
  assert.match(ctx.runStage().stdout, /base item spec/i);
  writeFileSync(join(ctx.specs, `${id}.json`), JSON.stringify(spec));
  writeFileSync(join(ctx.base, 'z005.json'), JSON.stringify({ ...JSON.parse(good), id: 'z005' }));
  assert.match(ctx.runStage().stdout, /copy of patterns\/z005\.json/);
  assert.equal(ctx.final().status, 1);
  writeFileSync(join(ctx.base, 'z005.json'), '{bad');
  assert.match(ctx.runStage().stdout, /could not verify merged pattern/);
  writeFileSync(ctx.gate, JSON.stringify({ ...gate, file: '../outside.json' }));
  assert.match(ctx.runStage().stdout, /fixed submission\.json/);
  assert.equal(ctx.final().status, 1);
});

test('the gated desk deletion reaches final with no candidate or item specification', (t) => {
  const ctx = fixture(t);
  const r = evaluateGate({
    project, nameStatus: `D\0${path}\0`,
    pr: { authorId: String(project.desk_bot_id), headRepo: 'loopfunder/life-zoo',
      baseRepo: 'loopfunder/life-zoo', headRef: 'desk/remove-z004-deadbeef' },
    git: { entryAt: () => null, existsOnBase: () => true },
  });
  assert.equal(r.ok, true, r.reason);
  rmSync(ctx.specs, { recursive: true });
  writeFileSync(ctx.gate, JSON.stringify({ kind: r.kind, path: r.path, item_id: r.itemId }));
  assert.match(ctx.runStage().stdout, /^ACCEPTED: removal of patterns\/z004\.json by the desk/);
  assert.equal(ctx.final().status, 0);
});

test('a missing or non-directory base collection cannot silently disable duplicate detection', (t) => {
  const ctx = fixture(t);
  writeFileSync(ctx.gate, JSON.stringify({ kind: 'add', path, item_id: id, file: 'submission.json' }));
  writeFileSync(join(ctx.out, 'submission.json'), good);
  rmSync(ctx.base, { recursive: true });
  assert.match(ctx.runStage().stdout, /base collection/i);
  writeFileSync(ctx.base, 'not a directory');
  assert.match(ctx.runStage().stdout, /base collection/i);
  assert.equal(ctx.final().status, 1);
});
