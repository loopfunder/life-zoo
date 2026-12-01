// The 64 x 64 working area is centered around the cropped starting box.
// A wider integer stride leaves a halo for exact stepping beyond the area.
const MIN = -16;
const MAX = 47;
const STRIDE = 256;
const ORIGIN = 80;
const NEIGHBORS = [-STRIDE - 1, -STRIDE, -STRIDE + 1, -1, 1, STRIDE - 1, STRIDE, STRIDE + 1];

export const encode = (x, y) => (y + ORIGIN) * STRIDE + x + ORIGIN;
export const decode = (cell) => [cell % STRIDE - ORIGIN, Math.floor(cell / STRIDE) - ORIGIN];
export const offset = (dx, dy) => dy * STRIDE + dx;

export class VerificationError extends Error {}

export function makeBudget(limit) {
  if (!Number.isSafeInteger(limit) || limit < 0) throw new VerificationError('invalid verification work budget');
  let remaining = limit;
  return (work) => {
    remaining -= work;
    if (remaining < 0) {
      throw new VerificationError('too large to verify within the work budget; try a smaller or more tightly interacting pattern');
    }
  };
}

export function bounds(cells) {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const cell of cells) {
    const [x, y] = decode(cell);
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return { left, top, right, bottom, width: right - left + 1, height: bottom - top + 1 };
}

function step(cells, spend, forced) {
  spend(8 * cells.size + 1);
  const neighbors = new Map();
  for (const cell of cells) {
    for (const delta of NEIGHBORS) {
      const site = cell + delta;
      neighbors.set(site, (neighbors.get(site) ?? 0) + 1);
    }
  }
  spend(neighbors.size);
  const next = new Set();
  for (const [site, count] of neighbors) {
    const alive = cells.has(site);
    if (count === 3 || (alive && count === 2)) {
      next.add(site);
      // A birth needs all three parents. Survival with two neighbors needs
      // both plus the survivor. Every valid two-way split must keep these
      // forced groups together. Other sites are tested in the replay below.
      if (forced && (!alive || count === 2)) {
        spend(12);
        const parents = alive ? [site] : [];
        for (const delta of NEIGHBORS) {
          const parent = site + delta;
          if (cells.has(parent)) parents.push(parent);
        }
        forced.push({ site, parents });
      }
    }
  }
  return next;
}

export function orbit(start, spec, spend) {
  const frames = [start];
  const forced = [];
  const startBox = bounds(start);
  for (let tick = 1; tick <= spec.period; tick++) {
    const links = [];
    const next = step(frames.at(-1), spend, links);
    forced.push(links);
    if (!next.size) throw new VerificationError(`the pattern dies out at generation ${tick}; choose a repeating pattern`);
    spend(next.size);
    const box = bounds(next);
    if (box.left < MIN || box.top < MIN || box.right > MAX || box.bottom > MAX) {
      throw new VerificationError(`generation ${tick} leaves the working area; use a more compact evolution`);
    }

    const dx = box.left - startBox.left;
    const dy = box.top - startBox.top;
    spend(start.size);
    const repeat = next.size === start.size &&
      [...start].every((cell) => next.has(cell + offset(dx, dy)));
    if (repeat && tick < spec.period) {
      throw new VerificationError(`the first return up to translation is at generation ${tick}; this enclosure requires period ${spec.period}`);
    }
    if (tick === spec.period) {
      if (!repeat) throw new VerificationError(`generation ${tick} does not match the start up to translation; check the rows or choose another enclosure`);
      const wanted = spec.kind === 'spaceship' ? [spec.dx, spec.dy] : [0, 0];
      if (dx !== wanted[0] || dy !== wanted[1]) {
        throw new VerificationError(`wrong displacement at generation ${tick}: got (${dx}, ${dy}), need (${wanted.join(', ')}); check orientation and direction`);
      }
      return { frames, forced, displacement: offset(dx, dy) };
    }
    frames.push(next);
  }
}

function linkedGroups(frames, frameIndex, edges, spend) {
  const period = frames.length;
  const starts = [0];
  for (let tick = 0; tick <= period; tick++) {
    starts.push(starts.at(-1) + frames[tick % period].size);
  }
  spend(starts.at(-1));
  const parents = Int32Array.from({ length: starts.at(-1) }, (_, i) => i);
  const ranks = new Uint8Array(parents.length);
  const root = (index) => {
    while (parents[index] !== index) {
      spend(1);
      parents[index] = parents[parents[index]];
      index = parents[index];
    }
    return index;
  };
  const union = (a, b) => {
    a = root(a);
    b = root(b);
    if (a === b) return;
    if (ranks[a] < ranks[b]) [a, b] = [b, a];
    parents[b] = a;
    if (ranks[a] === ranks[b]) ranks[a]++;
  };
  for (let tick = 0; tick < period; tick++) {
    for (const [child, ...sources] of edges[tick]) {
      spend(4);
      for (const source of sources) union(starts[tick + 1] + child, starts[tick] + source);
    }
  }

  const groups = new Map();
  for (const [cell, i] of frameIndex[0]) {
    const group = root(i);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(cell);
  }
  return [...groups.values()];
}

function partitionKey(start, a) {
  const firstSide = a.has(start.values().next().value);
  return [...start].map((site) => a.has(site) === firstSide ? '0' : '1').join('');
}

function keepsEvolvingSeparately(a, b, frames, displacement, spend) {
  const start = frames[0];
  const seen = new Set();
  for (;;) {
    spend(1 + start.size);
    const key = partitionKey(start, a);
    if (seen.has(key)) return true;
    seen.add(key);

    for (let tick = 1; tick <= frames.length; tick++) {
      a = step(a, spend);
      b = step(b, spend);
      // If either side dies, this is not a pair of recurring objects.
      if (!a.size || !b.size) return false;
      const goal = frames[tick % frames.length];
      const drift = tick === frames.length ? displacement : 0;
      spend(1 + a.size + b.size);
      if (a.size + b.size !== goal.size ||
          ![...a].every((site) => goal.has(site - drift) && !b.has(site)) ||
          ![...b].every((site) => goal.has(site - drift))) return false;
    }

    spend(a.size + b.size);
    a = new Set([...a].map((site) => site - displacement));
    b = new Set([...b].map((site) => site - displacement));
  }
}

function canEvolveSeparately(groups, frames, displacement, spend) {
  // Fix the first group in A. Binary counting avoids JS bitwise truncation
  // and is explicitly bounded by the work counter, even for many groups.
  const side = new Uint8Array(groups.length);
  for (;;) {
    let i = 1;
    while (i < side.length && side[i]) {
      spend(1);
      side[i++] = 0;
    }
    if (i === side.length) return false;
    side[i] = 1;

    const a = new Set();
    const b = new Set();
    for (let j = 0; j < groups.length; j++) {
      spend(1 + groups[j].length);
      const part = side[j] ? b : a;
      for (const cell of groups[j]) part.add(cell);
    }
    if (keepsEvolvingSeparately(a, b, frames, displacement, spend)) return true;
  }
}

function smallestPhase({ frames, forced, displacement }, spend) {
  let first = 0;
  for (let i = 1; i < frames.length; i++) {
    if (frames[i].size < frames[first].size) first = i;
  }
  if (!first) return { frames, forced, displacement };
  const nextFrames = [...frames.slice(first)];
  const nextForced = [...forced.slice(first)];
  for (let i = 0; i < first; i++) {
    spend(frames[i].size + 4 * forced[i].length);
    nextFrames.push(new Set([...frames[i]].map((site) => site + displacement)));
    nextForced.push(forced[i].map(({ site, parents }) => ({
      site: site + displacement,
      parents: parents.map((parent) => parent + displacement),
    })));
  }
  return { frames: nextFrames, forced: nextForced, displacement };
}

export function proveInteraction(cycle, spend) {
  // Every permanent split reaches all phases. Start with the smallest one
  // to reduce the number of candidate partitions.
  const { frames, forced, displacement } = smallestPhase(cycle, spend);
  const index = frames.map((frame) => {
    spend(frame.size);
    return new Map([...frame].map((cell, i) => [cell, i]));
  });
  const edges = forced.map((links, i) => {
    const next = index[(i + 1) % frames.length];
    const drift = i + 1 === frames.length ? displacement : 0;
    spend(4 * links.length);
    return links.map(({ site, parents }) => [next.get(site - drift), ...parents.map((cell) => index[i].get(cell))]);
  });
  // A split that persists from any phase must also reach phase zero.
  // The repeated partition can exchange sides, with no effect on independence.
  const groups = linkedGroups(frames, index, edges, spend);
  if (groups.length > 1 && canEvolveSeparately(groups, frames, displacement, spend)) {
    throw new VerificationError('the pattern splits into independently evolving groups; remove the extra object or make the groups interact');
  }
}

export function symmetryKey(cells, spend) {
  spend(8 * (cells.size + cells.size * Math.ceil(Math.log2(cells.size + 1))));
  const points = [...cells].map(decode);
  let best = null;
  for (const transpose of [false, true]) {
    for (const sx of [1, -1]) {
      for (const sy of [1, -1]) {
        let left = Infinity;
        let top = Infinity;
        const transformed = points.map(([x, y]) => {
          const a = sx * (transpose ? y : x);
          const b = sy * (transpose ? x : y);
          left = Math.min(left, a);
          top = Math.min(top, b);
          return [a, b];
        });
        // Exact, collision-free: nonnegative normalized coordinates are
        // packed with a stride wider than the working area.
        const key = transformed.map(([x, y]) => offset(x - left, y - top)).sort((a, b) => a - b).join(',');
        if (best === null || key < best) best = key;
      }
    }
  }
  return best;
}

/** Replay a verified reference until its first symmetry-equivalent return. */
export function representativeFromStart(start, spend) {
  const first = symmetryKey(start, spend);
  let best = first;
  let minimum = start.size;
  let frame = start;
  for (let tick = 1; tick <= 32; tick++) {
    frame = step(frame, spend);
    if (!frame.size) break;
    if (frame.size > start.size) continue;
    const key = symmetryKey(frame, spend);
    if (key === first) return best;
    if (frame.size < minimum || (frame.size === minimum && key < best)) {
      minimum = frame.size;
      best = key;
    }
  }
  throw new VerificationError('the base pattern did not return within 32 generations');
}
