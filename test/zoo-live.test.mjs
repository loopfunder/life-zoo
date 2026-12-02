import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/viewer-history.json' with { type: 'json' };
import { claimUrl, makeReplay, watch, Zoo } from '../src/zoo-live.js';
import { presence } from '../src/presence.js';

const id = 'z004';
const [accepted, withdrawal] = fixture.activity.events;
const [first, second] = fixture.timeline.items;
const old = first.accepted_at, removed = first.removed_at, replaced = second.accepted_at;
const row = { item_id: id, title: first.title, handle: first.handle };
const page = (cursor, live = [], events = []) => ({ now: replaced, cursor: String(cursor), live, events });
const pattern = { id, title: 'A specimen', author: 'unknown', frames: [[[1, 1]]] };
const open = { id, title: 'Four by four', tier: 'starter', effort: { minutes: 8 } };
const index = (built) => ({ patterns: built ? [pattern] : [], open: built ? [] : [open] });

test('activity snapshots track claims, checks, release and publication lag without inventing a specimen', () => {
  const zoo = new Zoo();
  zoo.publish(index(false));
  for (const state of ['claimed', 'submitted', 'checked', 'agreeing']) {
    zoo.activity(page(1, [{ ...row, state, since: old }]));
    assert.equal(zoo.status(id).state, state);
    assert.equal(zoo.status(id).handle, row.handle);
  }
  for (const kind of ['released', 'rejected']) {
    zoo.activity(page(4, [{ ...row, state: 'claimed', since: old }]));
    zoo.activity(page(6, [], [{ ...row, kind, seq: kind === 'released' ? 5 : 6, at: old }]));
    assert.equal(zoo.status(id).state, 'open');
  }
  zoo.activity(page(25, [], [accepted]));
  assert.equal(zoo.status(id).state, 'pending');
  assert.equal(zoo.patterns().length, 0);
  zoo.publish(index(true));
  assert.equal(zoo.status(id).state, 'built');
  assert.equal(zoo.status(id).handle, row.handle);
  zoo.activity(page(27, [], [withdrawal]));
  assert.equal(zoo.patterns().length, 0);
  zoo.publish(index(true));
  assert.equal(zoo.patterns().length, 0, 'stale published art stays withdrawn');
  zoo.publish(index(false));
  assert.equal(zoo.status(id).state, 'open');
  assert.equal(claimUrl(id), 'https://loopfunder.com/help-build/life-zoo?claim=z004');
});

test('replay leaves a removed installation out, preserves undated seeds and ends at the published world', () => {
  const history = [{ ...row, accepted_at: replaced, removed_at: null }, {
    ...row,
    accepted_at: old,
    removed_at: removed,
  }];
  const seeds = [{ ...pattern, id: 'z001' }, pattern];
  const replay = makeReplay(seeds, history);
  assert.equal(replay.length, 2);
  assert.deepEqual(replay.frame(0).patterns, []);
  assert.equal(replay.frame(1).patterns[0].id, 'z001');
  assert.deepEqual(replay.frame(2).patterns, seeds);
  assert.equal(replay.frame(2).at, replaced);
  for (let i = 0; i <= replay.length; i++) {
    assert.equal(replay.frame(i).outlines.length, 0);
    assert.equal(replay.frame(i).last?.row.removed_at ?? null, null);
  }
  assert.equal(replay.duration, 500);
  assert.deepEqual(makeReplay(seeds, []).frame(2).patterns, seeds);
});

test('offline desk backs off while the local index keeps delivering arrivals and removals', async () => {
  const zoo = new Zoo(), calls = [];
  let time = 0, built = false, scheduled;
  const stop = watch({
    zoo,
    now: () => time,
    schedule: (fn) => (scheduled = fn),
    cancel: () => {},
    readIndex: async () => index(built),
    readActivity: async () => {
      calls.push(time);
      throw Error('offline');
    },
    render: () => {},
  });
  await stop.enable(true);
  built = true;
  time = 15000;
  await scheduled();
  assert.equal(zoo.status(id).state, 'built');
  assert.equal(zoo.status(id).at, new Date(time).toISOString());
  built = false;
  time = 30000;
  await scheduled();
  assert.equal(zoo.status(id).state, 'open');
  assert.deepEqual(calls, [0, 30000]);
  await stop.enable(false);
});

test('presence uses cabinet coordinates, filters self and invalid points, and leaves on hide', async () => {
  let callback, left = 0, peers, count;
  const moves = [];
  const fake = {
    join: async (project, opts) => {
      assert.equal(project, 'life-zoo');
      callback = opts.onChange;
      return { active: true, move: (p) => moves.push(p), leave: () => left++ };
    },
  };
  const session = presence({
    load: async () => fake,
    draw: (p, n) => {
      peers = p;
      count = n;
    },
  });
  await session.enable(true);
  session.move('z009');
  assert.deepEqual(moves, [{ slot: 'z009', x: 1, y: 1 }]);
  callback({
    enabled: true,
    count: 3,
    selfKey: 'mine',
    visitors: [{ key: 'mine', x: 0, y: 0 }, { x: NaN, y: 0 }, { x: 80, y: -3, handle: '<img>' }],
  });
  assert.deepEqual(peers, [{ slot: 'z007', handle: 'a visitor' }]);
  assert.equal(count, 3);
  await session.enable(false);
  assert.equal(left, 1);
  callback({ enabled: true, count: 2, visitors: [{ x: 1, y: 1 }] });
  assert.equal(peers.length, 0);
});

test('a desk withdrawal arriving before the initial index can be followed by a replacement', () => {
  const zoo = new Zoo();
  zoo.activity(page(27, [], [withdrawal]));
  zoo.publish(index(true));
  assert.equal(zoo.status(id).state, 'empty');
  const replacement = { ...accepted, seq: 28, at: replaced, handle: '~fern' };
  zoo.activity(page(28, [], [replacement]));
  zoo.publish(index(true));
  assert.equal(zoo.status(id).state, 'pending');
  zoo.publish({ patterns: [{ ...pattern, title: 'New occupant', author: '~fern' }], open: [] });
  assert.equal(zoo.status(id).state, 'built');
});

test('a historical removal followed by acceptance cannot relabel the previous builder’s published art', () => {
  const zoo = new Zoo();
  zoo.publish({ patterns: [{ ...pattern, author: row.handle }], open: [] });
  zoo.activity(page(31, [], [accepted, withdrawal, { ...accepted, seq: 31, handle: '~next', at: replaced }]));
  assert.equal(zoo.status(id).state, 'pending');
  zoo.publish({ patterns: [{ ...pattern, author: '~next' }], open: [] });
  assert.equal(zoo.status(id).state, 'built');
});

test('an acceptance survives an older publication reopening the previous installation', () => {
  const zoo = new Zoo();
  zoo.publish(index(true));
  zoo.activity(page(27, [], [withdrawal]));
  zoo.activity(page(30, [], [{ ...accepted, seq: 30, at: replaced }]));
  zoo.publish(index(false));
  assert.equal(zoo.status(id).state, 'pending');
});

test('hiding cancels both reads, ignores late replies and resumes with the last cursor', async () => {
  const zoo = new Zoo(), pages = [], feeds = [], signals = [], timers = [];
  const watcher = watch({
    zoo,
    render: () => {},
    schedule: (fn) => (timers.push(fn), fn),
    cancel: () => {},
    readIndex: (signal) => {
      signals.push(signal);
      return new Promise((ok) => pages.push(ok));
    },
    readActivity: (_cursor, signal) => {
      signals.push(signal);
      return new Promise((ok) => feeds.push(ok));
    },
  });
  const slow = watcher.enable(true);
  watcher.enable(false);
  assert.ok(signals.every((s) => s.aborted));
  const fresh = watcher.enable(true);
  pages[1](index(true));
  feeds[1](page(52));
  await fresh;
  pages[0](index(false));
  feeds[0](page(11));
  await slow;
  assert.equal(timers.length, 1);
  assert.equal(zoo.cursor, '52');
  assert.equal(zoo.status(id).state, 'built');
  watcher.enable(false);
});

test('a late presence join leaves once and an unavailable module fails silently', async () => {
  let finish, left = 0;
  const load = async () => ({
    join: () =>
      new Promise((ok) => {
        finish = ok;
      }),
  });
  const session = presence({ load, draw: () => {} });
  const opening = session.enable(true);
  while (!finish) await Promise.resolve();
  const closing = session.enable(false);
  finish({
    move() {},
    leave() {
      left++;
    },
  });
  await Promise.all([opening, closing]);
  assert.equal(left, 1);
  const offline = presence({
    load: async () => {
      throw Error('unavailable');
    },
    draw: () => {},
  });
  await offline.enable(true);
  offline.move('z018');
  await offline.enable(false);
});

test('legacy built-only publications can replay and malformed slot metadata cannot replace a good register', async () => {
  const { readPublication } = await import('../src/zoo-live.js');
  assert.deepEqual(readPublication({ version: 1, patterns: [] }).open, []);
  const slot = { ...open, summary: 'A short cycle', needs: [], effort: { minutes: 8, why: 'A short trace' } };
  assert.equal(readPublication({ version: 1, patterns: [], open: [slot] }).open[0], slot);
  for (
    const invalid of [{ ...slot, effort: null }, { ...slot, id: 'z099' }, { ...slot, needs: 7 }, {
      ...slot,
      tier: 'unspecified',
    }]
  ) {
    assert.throws(() => readPublication({ version: 1, patterns: [], open: [invalid] }));
  }
});

test('the full recorded desk window reconciles a replaced enclosure regardless of request order', () => {
  const data = { patterns: [{ ...pattern, author: second.handle }], open: [] };
  for (const deskFirst of [true, false]) {
    const zoo = new Zoo();
    if (!deskFirst) zoo.publish(data);
    zoo.activity(fixture.activity);
    if (deskFirst) zoo.publish(data);
    assert.equal(zoo.status(id).state, 'built');
    assert.equal(zoo.status(id).handle, second.handle);
    assert.equal(zoo.cursor, fixture.activity.cursor);
    zoo.activity(fixture.activity);
    assert.equal(zoo.patterns().length, 1);
  }
});
