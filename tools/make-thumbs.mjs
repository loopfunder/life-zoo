#!/usr/bin/env node
// Render the catalogue at generation zero and draw a coarsened orbit study for each vacancy.
import {existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parsePattern} from './desk-check/pattern.mjs';
import {decode} from './desk-check/lib/life.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const studies = JSON.parse(readFileSync(new URL('./orbit-studies.json', import.meta.url)));
const read = path => readFileSync(path, 'utf8');
const esc = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const num = value => Number(value.toFixed(2));

function artwork(item, source) {
  const id = item.item_id;
  let title, drawing;
  if (source !== undefined) {
    const {start, pattern, box} = parsePattern(source, id);
    title = `${pattern.title}, generation zero, ${start.size} live cells`;
    const cell = Math.min(13, 134 / box.width, 76 / box.height);
    const side = num(cell * .87);
    const path = [...start].map(site => {
      const [x, y] = decode(site);
      return `M${num((160-cell*box.width)/2 + x*cell)} ${num((81-cell*box.height)/2 + y*cell)}h${side}v${side}h-${side}z`;
    }).join('');
    drawing = `<path fill="#305647" d="${path}"/>`;
  } else {
    title = `${id} ${item.detail.tier} density study, period ${item.spec.period}`;
    const {bands, width, height} = studies[id];
    const scale = Math.min(110/width, 65/height);
    const w = width*scale, h = height*scale;
    const dx = w/bands[0].length, dy = h/bands.length;
    const ink = ['', '#d1d7bd', '#b2c0a4', '#8ca58b', '#577c64'];
    const marks = bands.flatMap((band,y) => [...band].map((level,x) => level === '0' ? '' :
      `<rect x="${num((160-w)/2+x*dx)}" y="${num((81-h)/2+y*dy)}" width="${num(dx*.92)}" height="${num(dy*.92)}" fill="${ink[level]}"/>`));
    drawing = `<rect x="${num((160-w)/2-2)}" y="${num((81-h)/2-2)}" width="${num(w+4)}" height="${num(h+4)}" fill="none" stroke="#748a77" stroke-dasharray="3 2"/>${marks.join('')}`;
  }
  const label = source === undefined ? item.detail.tier.toUpperCase() : `PERIOD ${item.spec.period}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="104" viewBox="0 0 160 104" role="img"><title>${esc(title)}</title>
<defs><pattern id="grid" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M8 0H0V8" fill="none" stroke="#cbd3c2" stroke-width=".6"/></pattern></defs>
<rect width="160" height="104" fill="#e9eee2"/><rect width="160" height="81" fill="url(#grid)"/>${drawing}
<rect y="81" width="160" height="23" fill="#304d40"/><g fill="#faf7e8" font-family="monospace" font-size="10"><text x="7" y="97">${id.toUpperCase()}</text><text x="153" y="97" text-anchor="end">${label}</text></g></svg>\n`;
}

export function makeThumbs(root = ROOT, {check = false} = {}) {
  const directory = join(root, 'thumbs');
  if (!check) mkdirSync(directory, {recursive:true});
  const wanted = new Map();
  const itemsDir = join(root, 'desk/items');
  for (const file of readdirSync(itemsDir).filter(name => /^z\d{3}\.json$/.test(name)).sort()) {
    const item = JSON.parse(read(join(itemsDir, file)));
    const id = item.item_id;
    const piece = join(root, 'patterns', file);
    const exists = existsSync(piece);
    const hasSlot = item.detail.preview === `thumbs/slot-${id}.svg`;
    if (!exists && !hasSlot) continue;
    const svg = artwork(item, exists ? read(piece) : undefined);
    if (exists) wanted.set(`${id}.svg`, svg);
    if (hasSlot) wanted.set(`slot-${id}.svg`, svg);
  }
  for (const [file, svg] of wanted) {
    const path = join(directory, file);
    if (existsSync(path) && read(path) === svg) continue;
    if (check) throw new Error(`thumbs/${file} is out of date`);
    writeFileSync(path, svg);
  }
  for (const file of readdirSync(directory)) {
    if (!/^(slot-)?z\d{3}\.svg$/.test(file) || wanted.has(file)) continue;
    if (check) throw new Error(`thumbs/${file} is out of date`);
    unlinkSync(join(directory,file));
  }
  return wanted.size;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(`${makeThumbs(ROOT, {check: process.argv.includes('--check')})} enclosure plates`);
}
