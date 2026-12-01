// Mount just the Pages assets under a repository subpath without opening a port.
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
export const site = 'https://pages.example/life-zoo/';
const root = new URL('../', import.meta.url);
const mime = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
};

export async function staticAsset(route) {
  const url = new URL(route.request().url());
  if (!url.href.startsWith(site) || route.request().method() !== 'GET') return route.abort();
  const path = url.pathname.slice('/life-zoo/'.length) || 'index.html';
  if (
    !/^(index\.html|patterns\/index\.json|src\/[a-z\d-]+\.(?:js|css|jpg|svg)|thumbs\/(?:slot-)?z\d{3}\.svg)$/.test(
      path,
    )
  ) return route.fulfill({ status: 404 });
  try {
    const body = await readFile(new URL(path, root));
    await route.fulfill({ body, contentType: mime[extname(path)] });
  } catch {
    await route.fulfill({ status: 404 });
  }
}
export async function headless(module, executablePath) {
  const { chromium } = await import(module || 'playwright');
  return chromium.launch({ headless: true, executablePath, args: ['--single-process', '--disable-gpu'] });
}
