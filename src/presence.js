// Coordinates are stable enclosure addresses in a seven-column cabinet.
const valid = (id) => typeof id === 'string' && id.length === 4 && /^z(?:00[1-9]|0[12]\d|03[0-5])$/.test(id);
function point(slot) {
  if (!valid(slot)) return null;
  const i = Number(slot.slice(1)) - 1;
  return { slot, x: i % 7, y: Math.floor(i / 7) };
}
function visitors(state) {
  const peers = [];
  if (state?.enabled !== true || !Array.isArray(state.visitors)) return peers;
  for (const v of state.visitors.slice(0, 100)) {
    if (!Number.isFinite(v?.x) || !Number.isFinite(v.y) || (state.selfKey && v.key === state.selfKey)) continue;
    const x = Math.max(0, Math.min(6, Math.round(v.x))), y = Math.max(0, Math.min(4, Math.round(v.y)));
    const slot = valid(v.slot) ? v.slot : 'z' + String(y * 7 + x + 1).padStart(3, '0');
    const handle = typeof v.handle === 'string' && /^[~@]?[a-z\d][a-z\d-]{0,38}$/i.test(v.handle)
      ? v.handle
      : 'a visitor';
    peers.push({ slot, handle });
    if (peers.length === 50) break;
  }
  return peers;
}
export function presence({ load = () => import('https://loopfunder.com/js/world-presence.js'), draw }) {
  let turn = 0, channel, enabled = false, queue = Promise.resolve(), focus, timer, last = -Infinity;
  function send() {
    if (!channel || !focus) return;
    last = performance.now();
    try {
      Promise.resolve(channel.move(point(focus))).catch(() => {});
    } catch {}
  }
  return {
    enable(next) {
      if (next === enabled) return queue;
      enabled = next;
      const generation = ++turn;
      clearTimeout(timer);
      const previous = channel;
      channel = null;
      last = -Infinity;
      draw([], null);
      queue = queue.then(async () => {
        await previous?.leave();
        if (!next || generation !== turn) return;
        const api = await load();
        if (generation !== turn) return;
        const session = await api.join('life-zoo', {
          initialPoint: point(focus),
          fetch: (url, options) =>
            fetch(url, { ...options, credentials: 'omit', signal: AbortSignal.timeout(8000) }),
          sendBeacon: () => false,
          onChange: (state) => {
            if (generation !== turn) return;
            const peers = visitors(state);
            const count = state?.enabled && Number.isSafeInteger(state.count) && state.count >= 0
              ? state.count
              : null;
            draw(peers, count);
          },
        });
        if (session?.active === false || session === false) return;
        const joined = session?.move ? session : api;
        if (generation !== turn) await joined.leave();
        else {
          channel = joined;
          send();
        }
      }).catch(() => {});
      return queue;
    },
    move(slot) {
      if (!valid(slot) || focus === slot) return;
      focus = slot;
      if (!channel) return;
      clearTimeout(timer);
      const wait = 200 - (performance.now() - last);
      if (wait <= 0) send();
      else timer = setTimeout(send, wait);
    },
  };
}
