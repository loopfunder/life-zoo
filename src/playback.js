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
const validId = (id) => typeof id === 'string' && id.length === 4 && /^z(?:00[1-9]|0[12][0-9]|03[0-3])$/.test(id);

export function readIndex(raw) {
  if (raw?.version !== 1 || !Array.isArray(raw.patterns) || raw.patterns.length > 33) {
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
