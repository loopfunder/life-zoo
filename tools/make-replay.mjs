// Optional board media. Run from the project root with an existing browser and ffmpeg.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { headless, site, staticAsset } from './viewer-preview.mjs';

const scratch = await mkdtemp('shots/.replay-');
let browser, encoder;
try {
  browser = await headless(process.argv[2], process.argv[3]);
  const page = await browser.newPage({ viewport: { width: 1120, height: 900 }, reducedMotion: 'reduce' });
  let historySource = 'published register only';
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.href.startsWith(site)) return staticAsset(route);
    // Capture is read-only, including when the page would normally join presence.
    if (
      route.request().method() !== 'GET' || url.origin !== 'https://loopfunder.com' ||
      url.pathname !== '/api/desk' ||
      !['activity', 'timeline'].includes(url.searchParams.get('action')) ||
      url.searchParams.get('project') !== 'life-zoo'
    ) return route.abort();
    try {
      const res = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(6000) });
      const json = await res.json();
      if (
        res.ok && url.searchParams.get('action') === 'timeline' && json.project === 'life-zoo' &&
        Array.isArray(json.items)
      ) {
        historySource = json.items.length + ' timeline entries';
      }
      await route.fulfill({ status: res.status, json, headers: { 'access-control-allow-origin': '*' } });
    } catch {
      await route.abort().catch(() => {});
    }
  });
  await page.goto(site + '?replay=1');
  await page.waitForFunction(() =>
    document.querySelector('#scrubber')?.max > 0 && !document.querySelector('#scrubber').disabled
  );
  const cabinet = page.locator('#cabinet');
  const slider = page.locator('#scrubber');
  const length = Number(await slider.getAttribute('max'));
  const fps = 20, frames = Math.min(40 * fps, Math.ceil(length * fps / 4));
  encoder = spawn('ffmpeg', [
    '-loglevel',
    'error',
    '-f',
    'image2pipe',
    '-framerate',
    String(fps),
    '-vcodec',
    'mjpeg',
    '-i',
    'pipe:0',
    '-vf',
    'pad=ceil(iw/2)*2:ceil(ih/2)*2',
    '-c:v',
    'libvpx-vp9',
    '-b:v',
    '0',
    '-crf',
    '32',
    '-pix_fmt',
    'yuv420p',
    join(scratch, 'replay.webm'),
  ], { stdio: ['pipe', 'ignore', 'inherit'] });
  const done = once(encoder, 'close');
  done.catch(() => {});
  encoder.stdin.on('error', () => {});
  const write = (buffer) =>
    new Promise((ok, fail) => encoder.stdin.write(buffer, (error) => error ? fail(error) : ok()));
  let previous = -1, jpeg;
  for (let i = 0; i <= frames; i++) {
    const step = Math.floor(length * i / frames);
    if (step !== previous) {
      await slider.evaluate((el, value) => {
        el.value = value;
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }, String(step));
      await cabinet.locator('img:not([hidden])').evaluateAll((images) =>
        Promise.all(images.map((i) => i.decode()))
      );
      jpeg = await cabinet.screenshot({ type: 'jpeg', quality: 90 });
      previous = step;
    }
    await write(jpeg);
  }
  await writeFile(join(scratch, 'replay.jpg'), jpeg);
  for (let i = 0; i < fps; i++) await write(jpeg);
  encoder.stdin.end();
  const [code] = await done;
  if (code !== 0) throw Error('Video encoder exited with ' + code);
  for (const file of ['replay.jpg', 'replay.webm']) await rename(join(scratch, file), join('shots', file.replace('replay', 'zoo-history')));
  console.log(
    'Rendered ' + length + ' replay steps using ' + historySource + ' to shots/zoo-history.webm and shots/zoo-history.jpg',
  );
} finally {
  encoder?.stdin.destroy();
  if (encoder && encoder.exitCode === null) encoder.kill();
  await browser?.close();
  await rm(scratch, { recursive: true, force: true });
}
