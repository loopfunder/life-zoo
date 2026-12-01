import { playbackFrame, readIndex, selectedId } from './playback.js';

const byId = (id) => document.getElementById(id);
const canvas = byId('specimen-canvas');
const title = byId('specimen-title');
const label = byId('specimen-label');
const kind = byId('specimen-kind');
const credit = byId('specimen-credit');
const stats = byId('specimen-stats');
const readout = byId('readout');
const generationLabel = byId('generation');
const controls = byId('controls');
const motion = byId('motion');
const step = byId('step');
const reset = byId('reset');
const details = byId('coordinates');
const cells = byId('cell-list');
const announcement = byId('announcement');
const notice = byId('notice');
const list = byId('pattern-list');
const count = byId('collection-count');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const cards = new Map();
let playing = !reducedMotion.matches;
let patterns = [];
let selected = null;
let tick = 0;
let timer;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function windowFor(pattern, cycles) {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const frame of pattern.frames) {
    for (const [x, y] of frame) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  const dx = cycles * pattern.dx;
  const dy = cycles * pattern.dy;
  return {
    left: left + Math.min(0, dx), right: right + Math.max(0, dx),
    top: top + Math.min(0, dy), bottom: bottom + Math.max(0, dy),
  };
}

function draw(surface, view, tick, focused = false) {
  const width = surface.clientWidth;
  const height = surface.clientHeight;
  if (!width || !height) return;
  const scale = Math.min(devicePixelRatio || 1, 2);
  const pixelWidth = Math.round(width * scale);
  const pixelHeight = Math.round(height * scale);
  if (surface.width !== pixelWidth || surface.height !== pixelHeight) {
    surface.width = pixelWidth;
    surface.height = pixelHeight;
  }

  const { pattern, bounds, cycles } = view;
  const drawing = surface.getContext('2d');
  if (!drawing) return;
  drawing.setTransform(scale, 0, 0, scale, 0, 0);
  drawing.clearRect(0, 0, width, height);
  const { left, right, top, bottom } = bounds;
  const columns = right - left + 1;
  const rows = bottom - top + 1;
  const cell = Math.max(1, Math.floor(Math.min(width / (columns + 4), height / (rows + 3), focused ? 24 : 16)));
  const originX = Math.round((width - columns * cell) / 2 - left * cell);
  const originY = Math.round((height - rows * cell) / 2 - top * cell);
  const position = tick % (cycles * pattern.period);
  const phase = playbackFrame(pattern, position);
  const old = position > 0 ? playbackFrame(pattern, position - 1) : null;
  const background = pattern.kind === 'spaceship' ? '#152b29' : '#1a281b';
  const live = pattern.kind === 'spaceship' ? '#8edac9' : '#d8f887';
  const ghost = pattern.kind === 'spaceship' ? '#396360' : '#45583b';
  drawing.fillStyle = background;
  drawing.fillRect(0, 0, width, height);
  drawing.fillStyle = '#d8f88720';
  const spacing = Math.max(cell, 6);
  for (let y = ((originY % spacing) + spacing) % spacing; y < height; y += spacing) {
    for (let x = ((originX % spacing) + spacing) % spacing; x < width; x += spacing) drawing.fillRect(x, y, 1, 1);
  }
  const paint = (points, paintColor) => {
    drawing.fillStyle = paintColor;
    for (const [x, y] of points) {
      drawing.fillRect(originX + x * cell + 1, originY + y * cell + 1, Math.max(1, cell - 2), Math.max(1, cell - 2));
    }
  };
  if (old) paint(old, ghost);
  paint(phase, live);
}

function makeView(pattern, cycles) {
  return { pattern, bounds: windowFor(pattern, cycles - 1), cycles };
}

function timings(pattern) {
  return `Period ${pattern.period} · ${pattern.width} × ${pattern.height} · ${pattern.population} starting cells`;
}

function updateCoordinates() {
  if (!selected) return;
  const { pattern } = selected;
  generationLabel.textContent = `Generation ${tick} · Phase ${tick % pattern.period}`;
  if (!details.open) return;
  const sorted = [...playbackFrame(pattern, tick)].sort(([ax, ay], [bx, by]) => ay - by || ax - bx);
  cells.textContent = `${sorted.length} live cells. ${sorted.map(([x, y]) => `(${x}, ${y})`).join(', ')}`;
}

function paintAll() {
  for (const { canvas, view } of cards.values()) draw(canvas, view, tick);
  if (selected) draw(canvas, selected, tick, true);
  updateCoordinates();
}

function setMotion(next) {
  playing = next;
  clearInterval(timer);
  motion.textContent = playing ? 'Pause animation' : 'Play animation';
  if (playing && selected) timer = setInterval(() => { tick++; paintAll(); }, 620);
}

function revealSpecimen() {
  title.focus({ preventScroll: true });
  title.scrollIntoView({ block: 'start' });
}

function showPattern(id, focus = false) {
  const pattern = patterns.find((entry) => entry.id === id);
  if (!pattern) return;
  selected = makeView(pattern, 4);
  label.textContent = `Enclosure ${id.toUpperCase()}`;
  title.textContent = pattern.title;
  kind.textContent = pattern.kind;
  kind.dataset.kind = pattern.kind;
  stats.textContent = timings(pattern);
  const displacement = pattern.kind === 'spaceship' ? ` · Drift (${pattern.dx}, ${pattern.dy}) per period` : '';
  credit.textContent = `By ${pattern.author}${displacement}`;
  for (const [key, { link }] of cards) {
    if (key === id) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  }
  tick = 0;
  setMotion(playing);
  paintAll();
  if (focus) revealSpecimen();
}

function addCard(pattern) {
  const link = element('a', undefined, 'card');
  link.href = `#${pattern.id}`;
  const art = element('canvas', undefined, 'card-art');
  art.setAttribute('aria-hidden', 'true');
  const body = element('div', undefined, 'card-body');
  const metadata = element('p', `${pattern.id.toUpperCase()} / ${pattern.kind}`, 'card-meta');
  const name = element('h3', pattern.title);
  const detail = element('p', timings(pattern));
  const attribution = element('p', `By ${pattern.author}`, 'card-credit');
  body.append(metadata, name, detail, attribution);
  const arrow = element('span', '↗', 'card-arrow');
  arrow.setAttribute('aria-hidden', 'true');
  link.append(art, body, arrow);
  link.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (location.hash !== link.hash) history.pushState(null, '', link.hash);
    showPattern(pattern.id, true);
  });
  const li = element('li');
  li.append(link);
  list.append(li);
  cards.set(pattern.id, { link, canvas: art, view: makeView(pattern, 3) });
}

function announceFrame() {
  if (selected) announcement.textContent = `${selected.pattern.title}. ${generationLabel.textContent}.`;
}

motion.addEventListener('click', () => setMotion(!playing));
step.addEventListener('click', () => {
  setMotion(false);
  tick++;
  paintAll();
  announceFrame();
});
reset.addEventListener('click', () => {
  setMotion(false);
  tick = 0;
  paintAll();
  announceFrame();
});
details.addEventListener('toggle', () => {
  if (details.open) setMotion(false);
  updateCoordinates();
});
reducedMotion.addEventListener('change', (event) => setMotion(!event.matches));

function defaultId() {
  return (patterns.find(({ id }) => id === 'z002') ?? patterns[0])?.id;
}

function readHash() {
  const linkedId = selectedId(location.hash, patterns);
  const id = linkedId ?? (location.hash === '' ? defaultId() : null);
  if (id && selected?.pattern.id !== id) showPattern(id);
  if (linkedId) revealSpecimen();
}

window.addEventListener('hashchange', readHash);
const resize = new ResizeObserver(paintAll);

async function init() {
  try {
    const response = await fetch('./patterns/index.json');
    if (!response.ok) throw new Error('missing zoo index');
    patterns = readIndex(await response.json());
    count.textContent = `${patterns.length} ${patterns.length === 1 ? 'pattern' : 'patterns'}`;
    if (!patterns.length) {
      title.textContent = 'The zoo is empty';
      return;
    }
    for (const pattern of patterns) addCard(pattern);
    for (const node of [kind, readout, controls, details]) node.hidden = false;
    const linkedId = selectedId(location.hash, patterns);
    showPattern(linkedId ?? defaultId(), linkedId !== null);
    resize.observe(canvas);
    for (const card of cards.values()) resize.observe(card.canvas);
  } catch {
    title.textContent = 'The zoo could not load';
    notice.textContent = 'Reload to try again. For a local preview, generate the collection index first.';
    notice.hidden = false;
  }
}

init();
