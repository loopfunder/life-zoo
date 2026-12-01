// Verified frames are relative to generation zero. At each completed
// spaceship period, move the entire next cycle by its signed displacement.
export function playbackFrame(pattern, generation) {
  const cycle = Math.floor(generation / pattern.period);
  const frame = pattern.frames[generation % pattern.period];
  if (!cycle || pattern.kind === 'oscillator') return frame;
  return frame.map(([x, y]) => [x + cycle * pattern.dx, y + cycle * pattern.dy]);
}

export function selectedId(hash, patterns) {
  return patterns.find(({ id }) => hash === `#${id}`)?.id ?? null;
}

const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const validId = (id) => typeof id === 'string' && id.length === 4 && /^z(?:00[1-9]|0[12][0-9]|03[0-5])$/.test(id);

export function readIndex(raw) {
  if (raw?.version !== 1 || !Array.isArray(raw.patterns) || raw.patterns.length > 35) {
    throw new Error('invalid zoo index');
  }
  const seen = new Set();
  for (const pattern of raw.patterns) {
    if (!pattern || !validId(pattern.id) || seen.has(pattern.id) ||
        typeof pattern.title !== 'string' || typeof pattern.author !== 'string' ||
        !['oscillator', 'spaceship'].includes(pattern.kind) ||
        !integer(pattern.period, 2, 32) || !integer(pattern.dx, -32, 32) || !integer(pattern.dy, -32, 32) ||
        ((pattern.kind === 'oscillator') !== (pattern.dx === 0 && pattern.dy === 0)) ||
        !integer(pattern.width, 1, 32) || !integer(pattern.height, 1, 32) ||
        !integer(pattern.population, 1, 256) ||
        !Array.isArray(pattern.frames) || pattern.frames.length !== pattern.period ||
        !pattern.frames.every((frame) => Array.isArray(frame) && frame.length >= 1 && frame.length <= 4096 &&
          frame.every((cell) => Array.isArray(cell) && cell.length === 2 && cell.every((coord) => integer(coord, -16, 47))))) {
      throw new Error('invalid pattern in zoo index');
    }
    seen.add(pattern.id);
  }
  return raw.patterns;
}

// Each row describes what changes on the step leaving that phase, including
// the final transition into the translated first frame of a spaceship.
export function phaseLedger(pattern) {
  return pattern.frames.map((frame, phase) => {
    const before = new Set(frame.map(([x, y]) => x + ',' + y));
    const after = playbackFrame(pattern, phase + 1);
    const born = after.filter(([x, y]) => !before.has(x + ',' + y)).length;
    return { phase, live: frame.length, born, died: frame.length + born - after.length };
  });
}

function travel(dx, dy) {
  const parts = [];
  if (dx) parts.push(`${Math.abs(dx)} column${Math.abs(dx) === 1 ? '' : 's'} ${dx < 0 ? 'left' : 'right'}`);
  if (dy) parts.push(`${Math.abs(dy)} row${Math.abs(dy) === 1 ? '' : 's'} ${dy < 0 ? 'up' : 'down'}`);
  return parts.join(' and ');
}

export function observation(pattern, ledger) {
  const populations = ledger.map(row => row.live);
  const low = Math.min(...populations);
  const high = Math.max(...populations);
  const peak = ledger.find(row => row.live === high);
  const population = low === high
    ? `The outline changes while the population holds at ${low} live cells.`
    : `The population ranges from ${low} to ${high} cells, first reaching its peak in phase ${peak.phase}.`;
  if (pattern.kind === 'spaceship') return `${population} After ${pattern.period} steps the starting shape reappears ${travel(pattern.dx, pattern.dy)}.`;
  const busiest = ledger.reduce((best, row) => row.born + row.died > best.born + best.died ? row : best);
  return `${population} Step from phase ${busiest.phase} to ${(busiest.phase + 1) % pattern.period} to see ${busiest.born} births and ${busiest.died} deaths.`;
}
