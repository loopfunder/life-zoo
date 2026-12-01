import { readIndex } from './playback.js';

const desk = 'https://loopfunder.com/api/desk';
const validId = (id) => typeof id === 'string' && id.length === 4 && /^z(?:00[1-9]|0[12]\d|03[0-5])$/.test(id);
const states = new Set(['claimed', 'submitted', 'checked', 'agreeing']);
export const claimUrl = (id) => 'https://loopfunder.com/help-build/life-zoo?claim=' + encodeURIComponent(id);
const art = (p) => p && JSON.stringify([p.frames, p.title, p.author]);

async function json(url, signal) {
  const options = { credentials: 'omit', cache: 'no-cache', signal: AbortSignal.timeout(8000) };
  if (signal) options.signal = AbortSignal.any([signal, options.signal]);
  const response = await fetch(url, options);
  if (!response.ok) throw Error('Register unavailable');
  return response.json();
}
export function readPublication(data) {
  const patterns = readIndex(data);
  const open = data.open === undefined ? [] : data.open;
  const ids = new Set(patterns.map((p) => p.id));
  if (!Array.isArray(open) || open.length + ids.size > 35) throw Error('Invalid enclosure register');
  for (const slot of open) {
    if (
      !validId(slot?.id) || ids.has(slot.id) || typeof slot.title !== 'string' ||
      !['starter', 'standard', 'showcase'].includes(slot.tier) || !Number.isSafeInteger(slot.effort?.minutes) ||
      slot.effort.minutes <= 0 || typeof slot.effort.why !== 'string' || typeof slot.summary !== 'string' ||
      !Array.isArray(slot.needs) || !slot.needs.every((line) => typeof line === 'string')
    ) throw Error('Invalid enclosure');
    ids.add(slot.id);
  }
  return { patterns, open };
}
export async function published(signal) {
  return readPublication(await json('./patterns/index.json', signal));
}
function activity(cursor, signal) {
  const params = new URLSearchParams({ action: 'activity', project: 'life-zoo' });
  if (cursor !== null) params.set('since', cursor);
  return json(desk + '?' + params, signal);
}
export async function timeline() {
  try {
    const data = await json(desk + '?action=timeline&project=life-zoo');
    if (data.project === 'life-zoo' && Array.isArray(data.items)) return data;
  } catch { /* The local collection can be replayed on its own. */ }
  return null;
}

export class Zoo {
  index = null;
  cursor = null;
  seq = -1;
  live = new Map();
  latest = new Map();
  withdrawn = new Map();
  observed = new Map();
  activity(page) {
    if (typeof page?.cursor !== 'string' || !Array.isArray(page.live) || !Array.isArray(page.events)) {
      throw Error('Invalid activity');
    }
    this.live = new Map(
      page.live.filter((r) => validId(r?.item_id) && states.has(r.state)).map((r) => [r.item_id, r]),
    );
    // Keep the identity of a withdrawn installation across desk / Pages races.
    for (const e of [...page.events].sort((a, b) => a.seq - b.seq)) {
      if (!validId(e?.item_id) || !Number.isSafeInteger(e.seq) || e.seq <= this.seq) continue;
      this.seq = e.seq;
      if (!['accepted', 'removed', 'released', 'rejected'].includes(e.kind)) continue;
      const id = e.item_id;
      this.latest.set(id, e);
      if (e.kind === 'removed') {
        this.withdrawn.set(id, { art: art(this.index?.patterns.find((p) => p.id === id)), handle: e.handle });
        this.observed.delete(id);
      }
    }
    this.reconcile(this.index);
    this.cursor = page.cursor;
  }
  reconcile(index) {
    if (!index) return;
    for (const [id, old] of this.withdrawn) {
      const piece = index.patterns.find((p) => p.id === id);
      if (!piece) {
        this.withdrawn.delete(id);
        continue;
      }
      const event = this.latest.get(id), key = art(piece);
      const replacementCredit = event?.handle && piece.author === event.handle && piece.author !== old.handle;
      if (event?.kind === 'accepted' && (replacementCredit || (old.art && key !== old.art))) {
        this.withdrawn.delete(id);
      } else old.art ??= key;
    }
  }
  publish(index, now = Date.now()) {
    const before = new Map(this.index?.patterns.map((p) => [p.id, p]));
    const present = new Map(index.patterns.map((p) => [p.id, p]));
    for (const id of before.keys()) {
      if (!present.has(id)) {
        this.observed.delete(id);
        if (!this.withdrawn.has(id) && this.latest.get(id)?.kind !== 'removed') {
          this.latest.set(id, { kind: 'removed', at: new Date(now).toISOString() });
        }
      }
    }
    this.reconcile(index);
    if (this.index) {
      for (const [id, p] of present) {
        if (!before.has(id) || art(before.get(id)) !== art(p)) {
          this.observed.set(id, new Date(now).toISOString());
          if (this.latest.get(id)?.kind !== 'accepted' && !this.withdrawn.has(id)) this.latest.delete(id);
        }
      }
    }
    this.index = index;
  }
  patterns() {
    return (this.index?.patterns ?? []).filter((p) => !this.withdrawn.has(p.id));
  }
  status(id) {
    const pattern = this.patterns().find((p) => p.id === id);
    const event = this.latest.get(id);
    if (pattern) {
      const author = pattern.author === 'unknown' ? null : pattern.author;
      const matches = event?.kind === 'accepted' && (!author || !event.handle || author === event.handle);
      return {
        state: 'built',
        handle: author || (matches && event.handle) || null,
        at: (matches && event.at) || this.observed.get(id),
      };
    }
    const row = this.live.get(id);
    if (row) return { state: row.state, handle: row.handle, at: row.since };
    if (event?.kind === 'accepted') return { state: 'pending', handle: event.handle, at: event.at };
    return { state: this.index?.open.some((s) => s.id === id) ? 'open' : 'empty', at: event?.at };
  }
}

export function watch(
  {
    zoo,
    render,
    onFailure = () => {},
    readIndex = published,
    readActivity = activity,
    now = Date.now,
    schedule = setTimeout,
    cancel = clearTimeout,
  },
) {
  let request, timer, failures = 0, retryAt = 0, enabled = false;
  async function poll() {
    const start = now();
    const controller = new AbortController();
    request = controller;
    const current = () => !controller.signal.aborted;
    const local = async () => {
      try {
        const index = await readIndex(controller.signal);
        if (current()) {
          zoo.publish(index, now());
          render();
        }
      } catch {
        if (current() && !zoo.index) onFailure();
      }
    };
    const remote = async () => {
      if (now() < retryAt) return;
      try {
        const reply = await readActivity(zoo.cursor, controller.signal);
        if (!current()) return;
        zoo.activity(reply);
        failures = 0;
        retryAt = 0;
      } catch {
        if (!current()) return;
        zoo.live.clear();
        retryAt = now() + Math.min(240000, 15000 * 2 ** Math.min(4, ++failures));
      }
      if (zoo.index && current()) render();
    };
    await Promise.all([local(), remote()]);
    if (current()) timer = schedule(poll, Math.max(0, 15000 - (now() - start)));
  }
  return {
    enable(value) {
      if (enabled === value) return;
      enabled = value;
      if (enabled) return poll();
      request?.abort();
      cancel(timer);
    },
  };
}

export function makeReplay(patterns, history) {
  const pieces = new Map(patterns.map((p) => [p.id, p]));
  const rows = history.filter((r) => validId(r?.item_id) && Number.isFinite(Date.parse(r.accepted_at)));
  const current = new Set(rows.filter((r) => !r.removed_at).map((r) => r.item_id));
  const former = new Set(rows.filter((r) => r.removed_at).map((r) => r.item_id));
  const steps = [];
  function insert(row, at, remove = false) {
    const time = at ? Date.parse(at) : former.has(row.item_id) ? Infinity : -Infinity;
    steps.push({ row, at, remove, time });
  }
  for (const p of patterns) {
    if (!current.has(p.id)) insert({ item_id: p.id, title: p.title, handle: p.author }, null);
  }
  for (const row of rows) {
    insert(row, row.accepted_at);
    if (Number.isFinite(Date.parse(row.removed_at))) insert(row, row.removed_at, true);
  }
  steps.sort((a, b) => a.time - b.time || a.row.item_id.localeCompare(b.row.item_id));
  return {
    length: steps.length,
    duration: Math.min(40000, 250 * steps.length),
    frame(position) {
      const visible = new Map();
      for (const { row, remove } of steps.slice(0, position)) {
        if (!remove) visible.set(row.item_id, row);
        else if (visible.get(row.item_id) === row) visible.delete(row.item_id);
      }
      const last = steps[position - 1];
      const end = position === steps.length;
      const installed = [...visible.values()];
      return {
        patterns: end
          ? patterns
          : installed.filter((r) => !r.removed_at && pieces.has(r.item_id)).map((r) => pieces.get(r.item_id)),
        outlines: end ? [] : installed.filter((r) => r.removed_at || !pieces.has(r.item_id)),
        at: last?.at,
        last,
        end,
      };
    },
  };
}
