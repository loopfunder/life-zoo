import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addedBy, authorFrom, buildPatternsIndex, parseLog } from '../tools/registry/build-patterns-index.mjs';

const hasGit = spawnSync('git', ['--version']).status === 0;

function makeRepo() {
  const root = mkdtempSync(join(tmpdir(), 'registry-git-'));
  const repo = join(root, 'repo');
  mkdirSync(join(repo, 'patterns'), { recursive: true });
  const git = (email, name, date, ...args) =>
    execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], {
      cwd: repo,
      env: { PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: email, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
      stdio: ['ignore', 'pipe', 'pipe'],
    }).toString();
  git('t@example.invalid', 't', '2026-01-01T00:00:00Z', 'init', '-q', '-b', 'main', '--template=');
  return { root, repo, git };
}

const ALICE = '11+alice@users.noreply.github.com';
const BOB = '22+bob@users.noreply.github.com';
const DESK = '363262555+loopfunder-desk[bot]@users.noreply.github.com';

test('the generated index carries verified frames, stats, ordering and authors', () => {
  const blinker = { id: 'z001', title: 'Blinker', rows: ['ooo'] };
  const glider = { id: 'z002', title: 'Glider', rows: ['.o.', '..o', 'ooo'] };
  const oscillator = { kind: 'oscillator', period: 2, max_width: 6, max_height: 6, max_population: 10 };
  const spaceship = { ...oscillator, kind: 'spaceship', period: 4, dx: 1, dy: 1 };
  const { index, skipped } = buildPatternsIndex([
    { file: 'z002.json', text: JSON.stringify(glider), email: BOB, spec: spaceship },
    { file: 'z001.json', text: JSON.stringify(blinker), email: ALICE, spec: oscillator },
    { file: 'z003.json', text: JSON.stringify({ ...blinker, id: 'z003', rows: ['o'] }), spec: oscillator },
    { file: 'z004.json', text: '{not json', spec: oscillator },
    { file: 'z005.json', text: JSON.stringify({ ...blinker, id: 'z005' }), spec: oscillator },
  ]);

  assert.equal(index.version, 1);
  assert.equal(index.generated_by, 'tools/registry/build-patterns-index.mjs');
  assert.deepEqual(index.patterns.map(({ id, author, kind, period, dx, dy, width, height, population }) =>
    [id, author, kind, period, dx, dy, width, height, population]), [
    ['z001', 'alice', 'oscillator', 2, 0, 0, 3, 1, 3],
    ['z002', 'bob', 'spaceship', 4, 1, 1, 3, 3, 5],
  ]);
  assert.deepEqual(index.patterns[0].frames.map((f) => f.map(String).sort()), [
    ['0,0', '1,0', '2,0'], ['1,-1', '1,0', '1,1'],
  ]);
  assert.deepEqual(skipped.map((s) => s.file), ['z003.json', 'z004.json', 'z005.json']);
  assert.match(skipped[2].reason, /copy/);
});

test('history selects the latest addition in topological order', () => {
  const record = (email, name, message) => [email, name, message].join('\0') + '\x1e';
  const log = '\n' + record(BOB, 'Bob', 'latest addition') + '\n' + record(ALICE, 'Alice', 'first addition');
  assert.equal(authorFrom(parseLog(log)), 'bob');
  assert.equal(authorFrom(parseLog('')), null);
});

test('authorFrom honours Builder: ~name only from the desk App', () => {
  assert.equal(authorFrom({ email: DESK, name: 'loopfunder-desk[bot]', message: 'z004 (#1)\n\nBuilder: ~carol' }), '~carol');
  assert.equal(authorFrom({ email: ALICE, name: 'Alice', message: 'z004 (#1)\n\nBuilder: ~carol' }), 'alice');
});

test('real git: a pattern removed by the desk and added again is credited to the newest adder', { skip: !hasGit && 'git not installed' }, () => {
  const { root, repo, git } = makeRepo();
  try {
    const commit = (email, name, date, msg) => (git(email, name, date, 'add', '-A'), git(email, name, date, 'commit', '-q', '-m', msg));
    writeFileSync(join(repo, 'patterns', 'z004.json'), '{"id":"z004","v":1}');
    commit(ALICE, 'Alice', '2026-02-01T00:00:00Z', 'z004 (#1)');
    assert.equal(authorFrom(addedBy('z004.json', repo)), 'alice');

    rmSync(join(repo, 'patterns', 'z004.json'));
    commit(DESK, 'loopfunder-desk[bot]', '2026-03-01T00:00:00Z', 'Remove z004 (#2)');
    writeFileSync(join(repo, 'patterns', 'z004.json'), '{"id":"z004","v":2}');
    // Credit follows history, not dates: a re-adding commit with an earlier date is still the newest addition.
    commit(BOB, 'Bob', '2026-01-15T00:00:00Z', 'z004 (#3)');
    assert.equal(authorFrom(addedBy('z004.json', repo)), 'bob');

    rmSync(join(repo, 'patterns', 'z004.json'));
    commit(DESK, 'loopfunder-desk[bot]', '2026-04-01T00:00:00Z', 'Remove z004 (#4)');
    writeFileSync(join(repo, 'patterns', 'z004.json'), '{"id":"z004","v":3}');
    commit(DESK, 'loopfunder-desk[bot]', '2026-05-01T00:00:00Z', 'z004 (#5)\n\nBuilder: ~carol');
    assert.equal(authorFrom(addedBy('z004.json', repo)), '~carol');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('real git: a pattern never removed keeps its only adder, and a missing file gives no author', { skip: !hasGit && 'git not installed' }, () => {
  const { root, repo, git } = makeRepo();
  try {
    writeFileSync(join(repo, 'patterns', 'z004.json'), '{}');
    git(ALICE, 'Alice', '2026-02-01T00:00:00Z', 'add', '-A');
    git(ALICE, 'Alice', '2026-02-01T00:00:00Z', 'commit', '-q', '-m', 'z004 (#1)');
    writeFileSync(join(repo, 'patterns', 'z004.json'), '{"edited":true}');
    git(BOB, 'Bob', '2026-03-01T00:00:00Z', 'commit', '-q', '-am', 'edit z004');
    assert.equal(authorFrom(addedBy('z004.json', repo)), 'alice', 'an edit is not an addition');
    assert.deepEqual(addedBy('z099.json', repo), {});
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
