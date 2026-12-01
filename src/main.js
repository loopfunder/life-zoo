import { observation, phaseLedger, playbackFrame, readIndex, selectedId } from './playback.js';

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
const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
const copy = byId('copy');
const benchState = byId('bench-state');
const cards = new Map();
const slotList = byId('slot-list');
const tierFilter = byId('tier-filter');
const phaseRows = byId('phase-rows');
let slots = [];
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
  const colors = getComputedStyle(surface);
  drawing.fillStyle = colors.getPropertyValue('--plot');
  drawing.fillRect(0, 0, width, height);
  drawing.fillStyle = colors.getPropertyValue('--grid');
  const spacing = Math.max(cell, 6);
  for (let y = ((originY % spacing) + spacing) % spacing; y < height; y += spacing) drawing.fillRect(0, y, width, 1);
  for (let x = ((originX % spacing) + spacing) % spacing; x < width; x += spacing) drawing.fillRect(x, 0, 1, height);
  const paint = (points, paintColor) => {
    drawing.fillStyle = paintColor;
    for (const [x, y] of points) {
      drawing.fillRect(originX + x * cell + 1, originY + y * cell + 1, Math.max(1, cell - 2), Math.max(1, cell - 2));
    }
  };
  if (old) paint(old, colors.getPropertyValue('--ghost'));
  paint(phase, colors.getPropertyValue('--cell'));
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
  if (selected) draw(canvas, selected, tick, true);
  updateCoordinates();
}

function setMotion(next) {
  playing = next;
  clearInterval(timer);
  motion.textContent = playing ? 'Pause animation' : 'Play animation';
  benchState.textContent = playing ? 'Live' : 'Paused';
  benchState.dataset.live = String(playing);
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
  copy.textContent = 'Copy link';
  notice.hidden = true;
  kind.textContent = pattern.kind;
  kind.dataset.kind = pattern.kind;
  stats.textContent = timings(pattern);
  const displacement = pattern.kind === 'spaceship' ? ` · Drift (${pattern.dx}, ${pattern.dy}) per period` : '';
  credit.textContent = `By ${pattern.author}${displacement}`;
  const ledger = phaseLedger(pattern);
  byId('orbit-note').textContent = observation(pattern, ledger);
  phaseRows.replaceChildren();
  for (const phase of ledger) {
    const row = element('tr');
    const heading = element('th', String(phase.phase));
    heading.scope = 'row';
    row.append(heading, ...[phase.live, phase.born, phase.died].map(value => element('td', String(value))));
    phaseRows.append(row);
  }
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
  const art = element('img', undefined, 'card-art');
  art.src = `./thumbs/${pattern.id}.svg`;
  art.alt = '';
  art.loading = 'lazy';
  const plate = element('div', undefined, 'card-plate');
  plate.dataset.tone = String((Number(pattern.id.slice(1)) - 1) % 3);
  plate.append(art);
  const body = element('div', undefined, 'card-body');
  const metadata = element('p', `${pattern.id.toUpperCase()} · ${pattern.kind}`, 'card-meta');
  const name = element('h3', pattern.title);
  const detail = element('p', timings(pattern) + (pattern.kind === 'spaceship' ? ` · Drift (${pattern.dx}, ${pattern.dy})` : ''), 'card-stats');
  const attribution = element('p', `By ${pattern.author}`, 'card-credit');
  const arrow = element('span', '↗', 'card-arrow');
  arrow.setAttribute('aria-hidden', 'true');
  body.append(arrow, metadata, name, detail, attribution);
  link.append(plate, body);
  link.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (location.hash !== link.hash) history.pushState(null, '', link.hash);
    showPattern(pattern.id, true);
  });
  const li = element('li');
  const share = element('button', 'Copy link', 'copy card-copy');
  share.type = 'button';
  share.setAttribute('aria-label', `Copy link to ${pattern.title}`);
  share.addEventListener('click', () => copyPattern(pattern, share));
  li.append(link, share);
  list.append(li);
  cards.set(pattern.id, { link });
}

function showSlots() {
  const tier = tierFilter.value || 'all';
  const matches = slots.filter(slot => tier === 'all' || slot.tier === tier);
  byId('slot-count').textContent = `${matches.length} open enclosure${matches.length === 1 ? '' : 's'}${tier === 'all' ? '' : ' at this tier'}`;
  slotList.replaceChildren();
  for (const slot of matches) {
    const card = element('li', undefined, 'slot');
    const head = element('div', undefined, 'slot-head');
    const art = element('img');
    art.loading = 'lazy';
    art.src = `./thumbs/slot-${slot.id}.svg`;
    art.alt = '';
    const label = element('div');
    label.append(element('p', `${slot.id.toUpperCase()} · ${slot.tier}`, 'card-meta'), element('h3', slot.title));
    head.append(art, label);
    const effort = element('p', `About ${slot.effort.minutes} min · ${slot.effort.model} model`, 'slot-effort');
    const requirements = element('details');
    const needs = element('ul');
    for (const line of slot.needs) needs.append(element('li', line));
    requirements.append(element('summary', 'Requirements and effort'), needs, element('p', slot.effort.why));
    const contribute = element('a', 'Add this piece with your own agent');
    contribute.href = 'https://loopfunder.com/help-build/life-zoo';
    card.append(head, element('p', slot.summary), effort, requirements, contribute);
    slotList.append(card);
  }
}

tierFilter.addEventListener('change', showSlots);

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
colorScheme.addEventListener('change', paintAll);
async function copyPattern(pattern, button) {
  const url = new URL(location.href);
  url.hash = pattern.id;
  try {
    await navigator.clipboard.writeText(url.href);
    if (button === copy && selected.pattern !== pattern) return;
    button.textContent = 'Link copied';
    announcement.textContent = `Link to ${pattern.title} copied.`;
  } catch {
    notice.textContent = `Copy this specimen link: ${url.href}`;
    notice.hidden = false;
    notice.scrollIntoView({ block: 'nearest' });
  }
}
copy.addEventListener('click', () => { if (selected) copyPattern(selected.pattern, copy); });

function defaultId() {
  return (patterns.find(p => p.tier === 'showcase') ?? patterns.find(p => p.id === 'z002') ?? patterns[0])?.id;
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
    const index = await response.json();
    patterns = readIndex(index);
    slots = index.open ?? [];
    showSlots();
    count.textContent = `${String(patterns.length).padStart(2, '0')} ${patterns.length === 1 ? 'specimen' : 'specimens'}`;
    if (!patterns.length) {
      title.textContent = 'An open enclosure';
      benchState.textContent = 'Empty';
      notice.textContent = 'The bench is ready for its first checked pattern.';
      notice.hidden = false;
      byId('collection-note').textContent = 'No specimens yet. Visit Help build to contribute the first.';
      byId('collection-note').hidden = false;
      return;
    }
    const lead = defaultId();
    for (const pattern of [...patterns].sort((a, b) => Number(b.id === lead) - Number(a.id === lead))) addCard(pattern);
    for (const node of [kind, readout, controls, details, byId('orbit-ledger'), copy, generationLabel]) node.hidden = false;
    const linkedId = selectedId(location.hash, patterns);
    showPattern(linkedId ?? defaultId(), linkedId !== null);
    resize.observe(canvas);
  } catch {
    title.textContent = 'The zoo could not load';
    benchState.textContent = 'Unavailable';
    count.textContent = 'Register unavailable';
    notice.textContent = 'The specimen register is unavailable. Reload the page to try again.';
    notice.hidden = false;
  } finally {
    document.querySelector('.observation').setAttribute('aria-busy', 'false');
  }
}

init();
