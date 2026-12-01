// Optional. The browser sees only Pages assets and recorded or simulated replies.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { headless, site, staticAsset } from './viewer-preview.mjs';

const read = async (path) => JSON.parse(await readFile(new URL('../' + path, import.meta.url)));
const index = await read('patterns/index.json');
const recorded = await read('test/fixtures/viewer-history.json');
const first = index.open[0];
const specimen = index.patterns.find((p) => p.id === 'z004');
const arrivals = index.patterns.filter((p) => p !== specimen);
const oldIndex = {
  ...index,
  patterns: arrivals,
  open: [...index.open, { ...first, id: specimen.id, title: 'Four by four' }],
};
const time = '2026-12-01T17:33:03.343+00:00';
for (const width of [375, 1440]) {
  const browser = await headless(process.argv[2], process.argv[3]);
  try {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    const errors = [], failures = [], actions = [], cursors = [];
    let historyOffline = false;
    let activity = { now: time, cursor: '10', live: [], events: [] },
      publication = oldIndex,
      failure = false,
      historyReads = 0,
      loads = 0,
      polls = 0;
    page.on('pageerror', (e) => errors.push(e.message));
    await page.clock.install();
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.href === site + 'test/phone.html') {
        return route.fulfill({
          contentType: 'text/html',
          body: await readFile(new URL('../test/phone.html', import.meta.url)),
        });
      }
      if (url.href.startsWith(site)) {
        if (url.pathname.endsWith('/patterns/index.json')) return route.fulfill({ json: publication });
        return staticAsset(route);
      }
      assert.equal(route.request().method(), 'GET', 'the viewer check only reads');
      if (url.origin !== 'https://loopfunder.com') {
        failures.push(url.pathname);
        return route.abort();
      }
      if (url.pathname === '/js/world-presence.js') {
        loads++;
        return route.fulfill({
          contentType: 'text/javascript',
          headers: { 'access-control-allow-origin': '*' },
          body: `export async function join(project,{onChange}) {
             window.moves=[]; onChange({enabled:true,count:3,selfKey:'me',visitors:[
               {key:'me',slot:'z001',x:0,y:0},{slot:'z005',x:4,y:0,handle:'fern'},{x:1,y:1,handle:'<b>'}
             ]});return {active:true,move:p=>window.moves.push(p),leave:()=>window.left=true};
           }`,
        });
      }
      const action = url.searchParams.get('action');
      actions.push(action);
      assert.equal(url.searchParams.get('project'), 'life-zoo');
      if (action === 'timeline') {
        historyReads++;
        return route.fulfill({
          status: historyOffline ? 503 : 200,
          json: recorded.timeline,
          headers: { 'access-control-allow-origin': '*' },
        });
      }
      assert.equal(action, 'activity');
      polls++;
      cursors.push(url.searchParams.get('since'));
      return route.fulfill({
        status: failure ? 503 : 200,
        json: activity,
        headers: { 'access-control-allow-origin': '*' },
      });
    });
    await page.goto(site);
    await page.locator('.slot').first().waitFor();
    const spot = page.getByRole('button', { name: new RegExp(first.title) }).first();
    assert.ok(await spot.count(), 'open enclosures have a named keyboard-operable spot');
    await spot.focus();
    await spot.press('Enter');
    const dialog = page.getByRole('dialog'), claim = dialog.getByRole('link', { name: 'Claim this spot' });
    await dialog.waitFor();
    assert.equal(await claim.getAttribute('href'), 'https://loopfunder.com/help-build/life-zoo?claim=' + first.id);
    for (const slot of index.open) {
      await dialog.press('Escape');
      const tile = page.locator('.enclosure[data-id="' + slot.id + '"]');
      await tile.click();
      assert.ok(
        (await page.locator('#slot-why').textContent()).toLowerCase().includes(slot.effort.model + ' compute'),
      );
      assert.equal(
        await page.locator('#slot-meta').innerText(),
        slot.tier + ' · About ' + slot.effort.minutes + ' min',
      );
      assert.equal(
        await claim.getAttribute('href'),
        'https://loopfunder.com/help-build/life-zoo?claim=' + slot.id,
      );
      assert.equal(await page.locator('#slot-picture').evaluate((i) => i.complete && i.naturalWidth > 0), true);
    }
    await dialog.getByRole('button', { name: 'Close enclosure card' }).click();
    assert.equal(await dialog.count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(loads, 0);
    const tile = page.locator('.enclosure[data-id="z004"]');
    async function next() {
      await page.clock.fastForward(15100);
    }
    async function state(name) {
      await page.waitForFunction(
        (s) => document.querySelector('.enclosure[data-id="z004"]').dataset.state === s,
        name,
      );
    }
    for (const name of ['claimed', 'submitted', 'checked', 'agreeing']) {
      activity = {
        ...activity,
        cursor: String(Number(activity.cursor) + 1),
        live: [{ item_id: 'z004', title: 'Four by four', state: name, handle: '~fern', since: time }],
      };
      await next();
      await state(name);
      assert.match(await tile.getAttribute('aria-label'), /~fern/);
      await tile.click();
      assert.equal(await claim.count(), 0);
      await dialog.press('Escape');
      assert.equal(await tile.evaluate((b) => getComputedStyle(b).animationName), 'none');
    }
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    assert.equal(await tile.evaluate((b) => getComputedStyle(b).animationName), 'checking');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const [seq, kind] of [[17, 'released'], [19, 'rejected']]) {
      activity = {
        ...activity,
        cursor: String(seq),
        live: [],
        events: [{ item_id: 'z004', kind, seq, at: time, handle: '~fern' }],
      };
      await next();
      await state('open');
      await tile.click();
      assert.equal(await claim.getAttribute('href'), 'https://loopfunder.com/help-build/life-zoo?claim=z004');
      await dialog.press('Escape');
      assert.match(await page.locator('#activity-list').innerText(), /Reopened/);
      if (kind === 'released') {
        activity = {
          ...activity,
          cursor: '18',
          events: [],
          live: [{ item_id: 'z004', state: 'claimed', handle: '~fern', since: time }],
        };
        await next();
        await state('claimed');
      }
    }
    activity = { ...activity, cursor: '25', live: [], events: [{ ...recorded.activity.events[2], seq: 25 }] };
    await next();
    await state('pending');
    publication = index;
    await next();
    await state('built');
    assert.match(await page.locator('#activity-list').innerText(), /Placed by ~sol-seed-b/);
    await tile.click();
    assert.equal(await page.locator('#specimen-title').innerText(), specimen.title);
    await page.locator('#step').click();
    assert.match(await page.locator('#generation').innerText(), /Generation 1/i);
    assert.equal(cursors[1], '10');
    const worldIds = () =>
      page.locator('.enclosure[data-state="built"]').evaluateAll((es) => es.map((e) => e.dataset.id));
    const liveIds = await worldIds();
    const scene = () =>
      page.locator('.enclosure').evaluateAll((es) =>
        es.map((e) => [e.dataset.state, e.firstChild.hidden, e.firstChild.getAttribute('src')])
      );
    const liveScene = await scene();
    await page.locator('#visitors').click();
    await page.waitForFunction(() => document.querySelector('#people').textContent === '3 people here');
    assert.equal(await page.locator('.peers i').count(), 2);
    assert.equal(
      await page.locator('.enclosure[data-id="z005"]').evaluate((b) =>
        document.getElementById(b.getAttribute('aria-describedby'))?.textContent
      ),
      'Viewing this enclosure · fern',
    );
    await tile.focus();
    await page.clock.runFor(250);
    assert.deepEqual(await page.evaluate(() => window.moves.at(-1)), { slot: 'z004', x: 3, y: 0 });
    await page.locator('#visitors').click();
    assert.equal(await page.locator('.peers i').count(), 0);
    assert.equal(await page.evaluate(() => window.left), true);
    await page.locator('#replay').click();
    const slider = page.locator('#scrubber');
    await page.waitForFunction(() => !document.querySelector('#scrubber').disabled);
    assert.equal(await slider.inputValue(), '0');
    assert.deepEqual(await worldIds(), []);
    assert.equal(await page.locator('#pattern-list li').count(), 0);
    await slider.focus();
    await slider.press('End');
    assert.deepEqual(await worldIds(), liveIds);
    assert.deepEqual(await scene(), liveScene, 'the complete last frame matches the live cabinet');
    await slider.press('Home');
    await page.locator('#speed').selectOption('4');
    await page.locator('#play').click();
    await page.clock.runFor(280);
    await page.locator('#play').click();
    assert.equal(await page.locator('#play').innerText(), 'Play');
    assert.ok(Number(await slider.inputValue()) > 0);
    await page.locator('#speed').selectOption('16');
    await page.locator('#back-live').click();
    assert.deepEqual(await worldIds(), liveIds);
    assert.equal(await page.locator('#specimen-title').innerText(), specimen.title);
    assert.equal(new URL(page.url()).searchParams.has('replay'), false);
    await page.locator('#replay').click();
    await slider.waitFor();
    assert.equal(historyReads, 1);
    await page.locator('#back-live').click();
    // A failed desk still paints a new publication. No public write is exercised.
    failure = true;
    publication = oldIndex;
    await next();
    await state('open');
    publication = index;
    await next();
    await state('built');
    assert.match(await page.locator('#activity-list').innerText(), /Placed by/);
    failure = false;
    activity = { ...activity, cursor: '27', events: [recorded.activity.events[1]] };
    // The desk may be backing off after the simulated outage.
    for (let i = 0; i < 5 && await tile.getAttribute('data-state') === 'built'; i++) await next();
    await state('empty');
    assert.equal(await page.locator('#pattern-list a[href="#z004"]').count(), 0);
    publication = oldIndex;
    await next();
    await state('open');
    publication = index;
    activity = {
      ...activity,
      cursor: '28',
      events: [{ ...recorded.activity.events[0], seq: 28, handle: specimen.author }],
    };
    await next();
    await state('built');
    historyOffline = true;
    await page.goto(site + '?replay=1');
    await page.waitForFunction(() =>
      !document.querySelector('#replay-panel').hidden && !document.querySelector('#scrubber').disabled
    );
    assert.deepEqual(await worldIds(), []);
    await page.locator('#back-live').click();
    assert.deepEqual(await worldIds(), liveIds);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.goto(site + '#' + first.id);
    await dialog.waitFor();
    assert.equal(await claim.getAttribute('href'), 'https://loopfunder.com/help-build/life-zoo?claim=' + first.id);
    await dialog.press('Escape');
    await page.goto(site + 'test/phone.html');
    await page.waitForFunction(() => document.querySelector('#result')?.textContent === 'PASS');
    assert.deepEqual(errors, []);
    assert.deepEqual(failures, []);
    console.log(
      width + ' px passed · ' + index.open.length + ' claim cards · live, offline, replay and presence · ' +
        polls + ' activity reads',
    );
    await page.close();
  } finally {
    await browser.close();
  }
}
