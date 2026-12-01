import { claimUrl, makeReplay, timeline, watch, Zoo } from './zoo-live.js';
import { presence } from './presence.js';

const $ = (id) => document.getElementById(id);
function node(tag, text) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  return el;
}
function label(status) {
  const by = status.handle ? ' by ' + status.handle : '';
  switch (status.state) {
    case 'built':
      return 'Placed' + by;
    case 'claimed':
      return 'Claimed' + by;
    case 'submitted':
    case 'checked':
    case 'agreeing':
      return 'Being checked' + (status.handle ? ' · ' + status.handle : '');
    case 'pending':
      return 'Accepted · awaiting publication';
    case 'outline':
      return 'Historical outline';
    case 'open':
      return 'Open';
    default:
      return 'Empty enclosure';
  }
}
function age(at) {
  const mins = Math.max(0, Math.floor((Date.now() - Date.parse(at)) / 60000));
  if (!Number.isFinite(mins)) return 'Date unrecorded';
  if (!mins) return 'Just now';
  if (mins < 60) return mins + ' min ago';
  if (mins < 1440) return Math.floor(mins / 60) + ' h ago';
  return Math.floor(mins / 1440) + ' d ago';
}

export function cabinet({ collection, inspect, unavailable, reduced }) {
  const zoo = new Zoo(), tiles = new Map(), dialog = $('slot-dialog');
  const range = $('scrubber');
  let liveHash,
    selectedSlot,
    knownIndex = false,
    replay = false,
    pendingLink = new URL(location.href).searchParams.get('replay') === '1';
  let partialHistory = false, plan, historyRead, frame, position = 0, clock, playing = false, lastTime, elapsed;
  let session = 0, peopleWanted = !reduced.matches, lastNews = new Map(), lastLines, currentPatterns = [];
  const channel = presence({
    draw(peers, count) {
      const bySlot = new Map();
      for (const peer of peers) {
        if (!bySlot.has(peer.slot)) bySlot.set(peer.slot, []);
        bySlot.get(peer.slot).push(peer);
      }
      for (const [id, tile] of tiles) {
        const visitors = bySlot.get(id) ?? [];
        const names = visitors.map((v) => v.handle).join(', ');
        tile.description.textContent = names ? 'Viewing this enclosure · ' + names : '';
        tile.peers.replaceChildren(...visitors.map(() => node('i')));
        tile.button.title = [tile.button.getAttribute('aria-label'), tile.description.textContent].filter(Boolean)
          .join(' · ');
      }
      $('people').textContent = count === null ? '' : count + (count === 1 ? ' person here' : ' people here');
    },
  });
  function focusPoint(id) {
    channel.move(id);
  }
  for (let i = 1; i <= 35; i++) {
    const id = 'z' + String(i).padStart(3, '0');
    const button = node('button'), image = node('img'), peers = node('span'), description = node('span');
    button.type = 'button';
    button.className = 'enclosure';
    button.dataset.id = id;
    image.alt = '';
    image.hidden = true;
    peers.className = 'peers';
    peers.setAttribute('aria-hidden', 'true');
    description.id = 'viewers-' + id;
    description.className = 'sr-only';
    button.setAttribute('aria-describedby', description.id);
    button.append(image, node('span', id.toUpperCase()), peers, description);
    button.onclick = () => open(id);
    button.onfocus = button.onpointerenter = () => focusPoint(id);
    button.onanimationend = (e) => {
      if (e.animationName === 'settle') button.classList.remove('arrival');
    };
    $('enclosures').append(button);
    tiles.set(id, { button, image, peers, description });
  }
  function detail(id) {
    const slot = zoo.index?.open.find((s) => s.id === id);
    if (!slot || replay) return;
    const status = zoo.status(id);
    selectedSlot = id;
    $('slot-id').textContent = 'Enclosure ' + id.toUpperCase();
    $('slot-title').textContent = slot.title;
    $('slot-picture').src = './thumbs/slot-' + id + '.svg';
    $('slot-meta').textContent = slot.tier + ' · About ' + slot.effort.minutes + ' min';
    $('slot-state').textContent = label(status);
    $('slot-summary').textContent = slot.summary;
    const compute = { light: 'Light compute', standard: 'Standard compute', heavy: 'Heavy compute' };
    const estimate = Object.hasOwn(compute, slot.effort.model) ? compute[slot.effort.model] : '';
    $('slot-why').textContent = [estimate, slot.effort.why].filter(Boolean).join(' · ');
    $('slot-needs').replaceChildren(...slot.needs.map((line) => node('li', line)));
    const claim = $('claim');
    claim.hidden = $('slot-how').hidden = status.state !== 'open';
    if (claim.hidden) claim.removeAttribute('href');
    else claim.href = claimUrl(id);
    if (!dialog.open) {
      dialog.querySelector('details').open = false;
      dialog.showModal();
    }
  }
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    const id = selectedSlot;
    selectedSlot = null;
    if (id && location.hash === '#' + id) history.replaceState(null, '', location.pathname + location.search);
    if (document.activeElement === document.body) tiles.get(id)?.button.focus({ preventScroll: true });
  });
  function open(id) {
    focusPoint(id);
    if (currentPatterns.some((p) => p.id === id)) {
      inspect(id);
      return;
    }
    if (replay && frame?.end) leave();
    if (!replay && zoo.index?.open.some((s) => s.id === id)) {
      if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
      detail(id);
    }
  }
  function showStrip() {
    const states = new Map(), live = [], recent = [];
    for (const id of tiles.keys()) {
      const status = zoo.status(id), event = zoo.latest.get(id);
      let text = label(status);
      if (status.state === 'open' || status.state === 'empty') {
        if (!['released', 'rejected', 'removed'].includes(event?.kind)) continue;
        text = event.kind === 'removed' ? 'Removed' : 'Reopened';
      }
      const title = zoo.index.patterns.find((p) => p.id === id)?.title || zoo.index.open.find((s) =>
        s.id === id
      )?.title || id.toUpperCase();
      const entry = { id, text: title + ' · ' + text, at: status.at };
      states.set(id, entry.text);
      (['claimed', 'submitted', 'checked', 'agreeing', 'pending'].includes(status.state) ? live : recent).push(
        entry,
      );
    }
    recent.sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
    const rows = [...live, ...recent.slice(0, 5)];
    const changes = rows.filter((r) => lastNews.get(r.id) !== r.text).map((r) => r.text);
    // An expired lease may disappear from the current snapshot without a recent event.
    for (const [id, old] of lastNews) {
      if (!states.has(id) && /Claimed|Being checked/.test(old)) {
        if (zoo.status(id).state === 'open') changes.push(id.toUpperCase() + ' · Builder marker cleared');
      }
    }
    if (changes.length) $('activity-news').textContent = changes.join('. ');
    lastNews = states;
    const key = JSON.stringify(rows.map((r) => [r.text, age(r.at)]));
    if (key === lastLines) return;
    lastLines = key;
    $('activity-list').replaceChildren(...rows.map((r) => {
      const li = node('li', r.text);
      li.append(node('small', age(r.at)));
      return li;
    }));
    if (!rows.length) $('activity-list').append(node('li', 'Waiting for the first arrival.'));
  }
  function render() {
    if (!zoo.index) return;
    currentPatterns = replay ? frame?.patterns ?? [] : zoo.patterns();
    const pieces = new Map(currentPatterns.map((p) => [p.id, p]));
    const outlines = new Map(frame?.outlines.map((r) => [r.item_id, r]));
    const liveFrame = !replay || frame?.end;
    for (const [id, { button, image, description }] of tiles) {
      const piece = pieces.get(id), slot = zoo.index.open.find((s) => s.id === id);
      const status = !liveFrame
        ? { state: piece ? 'built' : outlines.has(id) ? 'outline' : 'empty', handle: piece?.author }
        : zoo.status(id);
      const previous = button.dataset.state;
      button.dataset.state = status.state;
      button.classList.toggle('checking', ['submitted', 'checked', 'agreeing'].includes(status.state));
      if (!reduced.matches && previous && previous !== 'built' && status.state === 'built') {
        button.classList.add('arrival');
      }
      const text = id.toUpperCase() + ' · ' +
        (piece?.title || outlines.get(id)?.title || slot?.title || 'Enclosure') + ' · ' + label(status);
      button.title = [text, description.textContent].filter(Boolean).join(' · ');
      button.setAttribute('aria-label', text);
      button.disabled = !piece && (!liveFrame || !slot);
      const src = piece ? './thumbs/' + id + '.svg' : slot && liveFrame ? './thumbs/slot-' + id + '.svg' : null;
      if (src && image.getAttribute('src') !== src) image.src = src;
      image.hidden = !src;
    }
    collection(currentPatterns, zoo.index.open, (id) => zoo.status(id), replay);
    if (!replay) showStrip();
    if (dialog.open && selectedSlot) {
      if (pieces.has(selectedSlot) || !zoo.index.open.some((s) => s.id === selectedSlot)) dialog.close();
      else detail(selectedSlot);
    }
    if (!knownIndex) {
      knownIndex = true;
      if (pendingLink) {
        pendingLink = false;
        void enter();
      } else if (zoo.index.open.some((s) => '#' + s.id === location.hash)) open(location.hash.slice(1));
    }
  }
  const watcher = watch({ zoo, render, onFailure: unavailable });
  function sync() {
    const live = !document.hidden && !replay;
    watcher.enable(live);
    $('visitors').setAttribute('aria-pressed', String(peopleWanted));
    $('visitors').textContent = peopleWanted ? 'Hide visitors' : 'Show visitors';
    channel.enable(live && peopleWanted && !pendingLink);
  }
  $('visitors').onclick = () => {
    peopleWanted = !peopleWanted;
    sync();
  };
  function pause() {
    playing = false;
    cancelAnimationFrame(clock);
    $('play').textContent = plan && position === plan.length ? 'Play again' : 'Play';
    if (replay && plan) $('replay-news').textContent = $('replay-caption').textContent;
  }
  function show(step) {
    position = step;
    frame = plan.frame(step);
    range.value = String(step);
    const date = frame.at ? new Date(frame.at).toISOString().slice(0, 10) + ' UTC' : 'Date unrecorded';
    const last = frame.last;
    const event = last
      ? last.row.item_id.toUpperCase() + ' · ' +
        (last.remove ? 'Removed' : 'Placed' + (last.row.handle ? ' by ' + last.row.handle : ''))
      : 'Before the first arrival';
    const n = frame.patterns.length + frame.outlines.length;
    const caption = [
      partialHistory ? 'Partial history' : null,
      date,
      n + (n === 1 ? ' specimen' : ' specimens'),
      event,
    ].filter(Boolean).join(' · ');
    $('replay-caption').textContent = caption;
    range.setAttribute('aria-valuetext', caption);
    render();
  }
  function advance(time) {
    if (!playing) return;
    elapsed += (time - lastTime) * Number($('speed').value);
    lastTime = time;
    const step = Math.min(plan.length, Math.floor(elapsed * plan.length / plan.duration));
    if (step !== position) show(step);
    if (position === plan.length) pause();
    else clock = requestAnimationFrame(advance);
  }
  function play() {
    if (!plan?.length) return;
    if (position === plan.length) show(0);
    elapsed = position * plan.duration / plan.length;
    lastTime = performance.now();
    playing = true;
    $('play').textContent = 'Pause';
    clock = requestAnimationFrame(advance);
  }
  $('play').onclick = () => playing ? pause() : play();
  range.oninput = () => {
    show(Number(range.value));
    pause();
  };
  function mode(value) {
    replay = value;
    sync();
    $('replay-panel').hidden = !value;
    for (const id of ['happening', 'replay', 'visitors', 'people', 'workshop']) $(id).hidden = value;
    const url = new URL(location.href);
    if (value) url.searchParams.set('replay', '1');
    else url.searchParams.delete('replay');
    history.replaceState(null, '', url);
  }
  async function enter() {
    if (replay || !zoo.index) return;
    const generation = ++session;
    liveHash = location.hash;
    mode(true);
    plan = null;
    frame = null;
    $('play').disabled = range.disabled = true;
    $('replay-caption').textContent = 'Opening the collection history…';
    $('back-live').focus({ preventScroll: true });
    $('cabinet').scrollIntoView({ block: 'start' });
    render();
    const data = await (historyRead ??= timeline());
    if (generation !== session) return;
    partialHistory = data?.truncated === true;
    plan = makeReplay(zoo.patterns(), data?.items ?? []);
    range.max = String(plan.length);
    $('play').disabled = range.disabled = !plan.length;
    show(0);
    pause();
    if (!reduced.matches && !document.hidden) play();
  }
  $('replay').onclick = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    e.preventDefault();
    if (zoo.index) void enter();
    else pendingLink = true;
  };
  function leave() {
    if (location.hash !== liveHash) history.replaceState(null, '', location.pathname + location.search + liveHash);
    ++session;
    pause();
    frame = plan = null;
    mode(false);
    render();
    $('replay').focus({ preventScroll: true });
  }
  $('back-live').onclick = leave;
  reduced.addEventListener('change', () => {
    if (reduced.matches) {
      pause();
      peopleWanted = false;
      sync();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
    sync();
  });
  window.addEventListener('pagehide', () => {
    pause();
    watcher.enable(false);
    channel.enable(false);
  });
  window.addEventListener('pageshow', sync);
  // Defer until the caller has connected its collection and deep-link handlers.
  queueMicrotask(sync);
  return { open, focusPoint };
}
