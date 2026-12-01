#!/usr/bin/env node
// Regenerate the three seed briefs and 30 one-file enclosures.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IDS } from './pattern.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ITEMS_DIR = join(ROOT, 'desk', 'items');

// Title, period, dx, dy, maximum starting width, height and population.
// Warm-ups also have a row sketch. Slashes separate grid rows.
const TARGETS = [
  ["Blinker",2,0,0,3,1,3],
  ["Pulsar",3,0,0,13,13,48],
  ["Glider",4,1,1,3,3,5],
  ["Four by four",2,0,0,4,4,6,"..o./o..o/o..o/.o.."],
  ["Clockwork",2,0,0,4,4,6,"..o./o.o./.o.o/.o.."],
  ["Corner pulse",2,0,0,4,4,8,"oo../oo../..oo/..oo"],
  ["Diagonal corners",2,0,0,5,5,8,"...oo/....o/.o.o./o..../oo..."],
  ["Crossing sparks",2,0,0,8,8,12,"....o.../..o.o.../......o./oo....../......oo/.o....../...o.o../...o...."],
  ["Twin brackets",2,0,0,8,5,14,"oo....oo/o.o..o.o/..o..o../..o..o../...oo..."],
  ["Two crowns",2,0,0,5,8,18,"oo.oo/o...o/.ooo./...../...../.ooo./o...o/oo.oo"],
  ["Three beats",3,0,0,8,6,12,".....o../oooo...o/...o...o/.......o/....o.../.....oo."],
  ["Three step bend",3,0,0,6,7,13,".oo.../o..o../o.o..o/.o...o/.....o/..o.../...oo."],
  ["The westbound ship",4,-2,0,5,4,9,"oooo./o...o/o..../.o..o"],
  ["Compact period three",3,0,0,8,9,14],
  ["Seven square pulse",3,0,0,7,7,16],
  ["Eight square pulse",3,0,0,8,8,18],
  ["Small period four",4,0,0,6,6,12],
  ["Four beat square",4,0,0,7,7,12],
  ["Heavy westbound ship",4,-2,0,7,5,13],
  ["Middleweight westbound ship",4,-2,0,6,5,11],
  ["Octagonal pulse",5,0,0,8,8,16],
  ["Five beat bend",5,0,0,8,7,18],
  ["Six beat square",6,0,0,8,8,16],
  ["Seven beat oscillator",7,0,0,13,9,28],
  ["Narrow period eight",8,0,0,5,10,15],
  ["Compact period eight",8,0,0,7,7,19],
  ["Nine beat corridor",9,0,0,16,11,34],
  ["Ten beat oscillator",10,0,0,13,10,40],
  ["Eleven beat oscillator",11,0,0,17,17,62],
  ["Twelve beat oscillator",12,0,0,13,13,34],
  ["Compact period fourteen",14,0,0,7,6,22],
  ["Pentadecathlon",15,0,0,3,10,12],
  ["Twenty two beat oscillator",22,0,0,32,32,256],
];

export function buildAllItems() {
  return TARGETS.map(([name, period, dx, dy, max_width, max_height, max_population, sketch], index) => {
    const id = IDS[index];
    const slot = `patterns/${id}.json`;
    const tier = index < 3 ? 0 : 1 + Math.floor((index - 3) / 10);
    const kind = dx || dy ? 'spaceship' : 'oscillator';
    const spec = { kind, period, max_width, max_height, max_population };
    if (kind === 'spaceship') Object.assign(spec, { dx, dy });
    const motion = kind === 'spaceship' ? ` with signed displacement (${dx}, ${dy}) in columns and rows` : ' with zero displacement';
    const goal = `An exact period-${period} ${kind}${motion}, starting in a live bounding box at most ${max_width} by ${max_height} with at most ${max_population} live cells.`;
    const title = [name, `A warm-up — ${name}`, `Compact — ${name}`, `Specialist — ${name}`][tier];
    const brief = [
      goal,
      sketch && `For a first attempt use the starting sketch \`${sketch}\`. Split at each slash into a separate string. If that orbit is already in the zoo, find another that meets this enclosure’s limits.`,
      `See docs/FORMAT.md. Give the pattern its own title and put the JSON at ${slot}. The pull request title is ${id}.`,
    ].filter(Boolean).join('\n\n');
    const acceptance = [
      `Only one new UTF-8 JSON file at ${slot}, at most 4,096 bytes. ${goal}`,
      'It stays inside the working area, cannot split into independent repeating groups, and differs from all merged orbits up to phase, translation, rotation and reflection.',
      `Run node tools/desk-check/local.mjs ${slot} and look for ACCEPTED.`,
    ].join(' ');
    return {
      item_id: id,
      title,
      brief,
      acceptance,
      slot_path: slot,
      check_kind: 'auto',
      points: 10 * Math.max(tier, 1),
      depends_on: [],
      spec,
    };
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  mkdirSync(ITEMS_DIR, { recursive: true });
  const items = buildAllItems();
  for (const item of items) {
    writeFileSync(join(ITEMS_DIR, `${item.item_id}.json`), `${JSON.stringify(item, null, 2)}\n`);
  }
  console.log(`wrote ${items.length} enclosure briefs`);
}
