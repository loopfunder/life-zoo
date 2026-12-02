import { observation, phaseLedger, playbackFrame, selectedId } from './playback.js';

import { cabinet } from './cabinet.js';
import { countLine, countParts, readBoard } from './count-line.js';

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
// One count line from the desk board read at page load (and again when a new
// contributor's piece is published); without it, only the built part shows.
const words = { built_one: 'pattern', built_many: 'patterns', item_one: 'enclosure', item_many: 'enclosures' };
const founders = new Set(['z001', 'z002', 'z003', 'z034', 'z035']);
let board = null, boardAsked = 0, inReplay = false;
function askBoard() {
  boardAsked = Date.now();
  readBoard('life-zoo').then((next) => {
    board = next;
    if (!inReplay) {
      showCount();
      showSlots();
    }
  }).catch(() => {});
}
function showCount() {
  const ids = patterns.map((p) => p.id);
  count.textContent = countLine(countParts(ids, board, founders), words);
  if (board && Date.now() - boardAsked > 60000 && ids.some((id) => board.tickets.has(id) && !board.merged.has(id))) askBoard();
}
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
  link.onfocus = link.onpointerenter = () => world.focusPoint(pattern.id);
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
  const attribution = element('p', `Placed by ${pattern.author}`, 'card-credit');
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
  cards.set(pattern.id, { link, li, pattern, attribution });
}

const slotCards = new Map();
let statusFor;
function showSlots() {
  const tier = tierFilter.value;
  let available = 0, inProgress = 0;
  const ids = new Set(slots.map((s) => s.id));
  for (const [id, card] of slotCards) {
    if (!ids.has(id)) {
      card.li.remove();
      slotCards.delete(id);
    }
  }
  for (const slot of slots) {
    let card = slotCards.get(slot.id);
    if (!card) {
      const li = element('li', undefined, 'slot');
      const head = element('button', undefined, 'slot-head');
      head.type = 'button';
      head.onclick = () => world.open(slot.id);
      head.onfocus = head.onpointerenter = () => world.focusPoint(slot.id);
      const art = element('img');
      art.loading = 'lazy';
      art.src = `./thumbs/slot-${slot.id}.svg`;
      art.alt = '';
      const body = element('span');
      const meta = element('span', '', 'card-meta');
      const name = element('strong');
      const progress = element('p', '', 'slot-effort');
      const summary = element('p');
      body.append(meta, name);
      head.append(art, body);
      li.append(head, summary, progress);
      slotList.append(li);
      card = { li, head, meta, name, progress, summary };
      slotCards.set(slot.id, card);
    }
    const { state, handle } = statusFor(slot.id);
    const text = state === 'claimed'
      ? 'Claimed'
      : state === 'pending'
      ? 'Awaiting publication'
      : state === 'open'
      ? 'Open'
      : 'Being checked';
    card.head.setAttribute('aria-label', slot.title + ' · ' + text + (handle ? ' · ' + handle : ''));
    card.meta.textContent = slot.id.toUpperCase() + ' · ' + slot.tier;
    card.name.textContent = slot.title;
    card.summary.textContent = slot.summary;
    card.progress.textContent = text + (handle ? ' · ' + handle : '') + ' · About ' + slot.effort.minutes + ' min';
    card.li.hidden = tier !== 'all' && slot.tier !== tier;
    if (!card.li.hidden) {
      if (state === 'open') available++;
      else inProgress++;
    }
  }
  // Unfiltered, the open number is the board's, so it agrees with the count line.
  if (tier === 'all' && board) available = Math.max(0, board.open);
  const caption = available + ' open enclosure' + (available === 1 ? '' : 's') +
    (inProgress ? ' · ' + inProgress + ' in progress' : '');
  if (byId('slot-count').textContent !== caption) byId('slot-count').textContent = caption;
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
  url.searchParams.delete('replay');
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
  // Lead with the showcase specimen that has the longest cycle; on a tie the newer one wins.
  const showcase = patterns.filter(p => p.tier === 'showcase')
    .reduce((best, p) => !best || (p.period ?? 0) >= (best.period ?? 0) ? p : best, undefined);
  return (showcase ?? patterns.find(p => p.id === 'z002') ?? patterns[0])?.id;
}

function readHash() {
  const linkedId = selectedId(location.hash, patterns);
  const id = linkedId ?? (location.hash === '' ? defaultId() : null);
  if (id && selected?.pattern.id !== id) showPattern(id);
  if (linkedId) revealSpecimen();
  else if (slots.some(slot => '#'+slot.id === location.hash)) world.open(location.hash.slice(1));
}

window.addEventListener('hashchange', readHash);
const resize = new ResizeObserver(paintAll);

let ready = false, previousReplay = false, liveSelection;
let patternKey, slotKey;
const world = cabinet({
  reduced: reducedMotion,
  inspect(id) {
    if (location.hash !== '#' + id) history.pushState(null, '', '#' + id);
    showPattern(id, true);
  },
  collection(next, open, status, replay) {
    const entering = replay && !previousReplay;
    const leaving = !replay && previousReplay;
    if (entering) liveSelection = selected?.pattern.id;
    previousReplay = replay;
    const first = !ready;
    ready = true;
    document.querySelector('.observation').setAttribute('aria-busy', 'false');
    statusFor = status;
    const slotsVersion = replay ? 'replay' : JSON.stringify(open.map((s) => [s, status(s.id)]));
    if (slotKey !== slotsVersion) {
      slotKey = slotsVersion;
      slots = replay ? [] : open;
      showSlots();
    }
    const nextKey = JSON.stringify(next.map((p) => [p, replay ? p.author : status(p.id).handle]));
    if (nextKey === patternKey && !leaving && !entering) return;
    patternKey = nextKey;
    patterns = next;
    const byPattern = new Map(patterns.map((p) => [p.id, p]));
    for (const [id, card] of cards) {
      if (!byPattern.has(id) || JSON.stringify(card.pattern) !== JSON.stringify(byPattern.get(id))) {
        card.li.remove();
        cards.delete(id);
      }
    }
    const lead = defaultId();
    const ordered = [...patterns].sort((a, b) => Number(b.id === lead) - Number(a.id === lead));
    for (const [i, p] of ordered.entries()) {
      if (!cards.has(p.id)) addCard(p);
      const card = cards.get(p.id);
      if (list.children[i] !== card.li) list.insertBefore(card.li, list.children[i] ?? null);
      const author = replay ? p.author : status(p.id).handle;
      card.attribution.textContent = author ? 'Placed by ' + author : 'Placed · builder unrecorded';
    }
    inReplay = replay;
    if (replay) {
      count.textContent = String(patterns.length).padStart(2, '0') + ' ' +
        (patterns.length === 1 ? 'specimen' : 'specimens');
    } else showCount();
    for (const control of [kind, readout, controls, details, byId('orbit-ledger'), copy, generationLabel]) {
      control.hidden = !patterns.length;
    }
    byId('collection-note').hidden = Boolean(patterns.length);
    if (!patterns.length) {
      clearInterval(timer);
      selected = null;
      canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
      title.textContent = 'An open enclosure';
      label.textContent = 'Specimen register';
      benchState.textContent = 'Empty';
      benchState.dataset.live = 'false';
      byId('orbit-note').textContent = '';
      notice.hidden = true;
      byId('collection-note').textContent = replay
        ? 'Before the next placement.'
        : 'The bench is ready for its first checked pattern.';
      return;
    }
    const linked = selectedId(location.hash, patterns);
    const id = (leaving && byPattern.has(liveSelection) && liveSelection) || (first && linked) ||
      (byPattern.has(selected?.pattern.id) && selected.pattern.id) || lead;
    if (!selected || JSON.stringify(selected.pattern) !== JSON.stringify(byPattern.get(id)) || leaving) {
      showPattern(id, Boolean(first && linked && !new URL(location.href).searchParams.has('replay')));
    }
  },
  unavailable() {
    title.textContent = 'The zoo could not load';
    benchState.textContent = 'Unavailable';
    count.textContent = 'Register unavailable';
    notice.textContent = 'The specimen register is unavailable. Checking again shortly.';
    notice.hidden = false;
    document.querySelector('.observation').setAttribute('aria-busy', 'false');
  },
});
const bench = document.querySelector('.observation');
function benchFocus() {
  if (selected) world.focusPoint(selected.pattern.id);
}
bench.addEventListener('focusin', benchFocus);
bench.addEventListener('pointerenter', benchFocus);
resize.observe(canvas);
askBoard();
