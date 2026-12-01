#!/usr/bin/env node
// Regenerate the historical, teaching and contribution enclosures.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IDS } from './pattern.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ITEMS_DIR = join(ROOT, 'desk', 'items');

// Title, period, dx, dy, maximum starting width, height and population.

const TARGETS = [
  ["Blinker",2,0,0,3,1,3],
  ["Pulsar",3,0,0,13,13,48],
  ["Glider",4,1,1,3,3,5],
  ["Four by four",2,0,0,4,4,6],
  ["Clockwork",2,0,0,4,4,6],
  ["Corner pulse",2,0,0,4,4,8],
  ["Diagonal corners",2,0,0,5,5,8],
  ["Crossing sparks",2,0,0,8,8,12],
  ["Twin brackets",2,0,0,8,5,14],
  ["Two crowns",2,0,0,5,8,18],
  ["Three beats",3,0,0,8,6,12],
  ["Three step bend",3,0,0,6,7,13],
  ["The westbound ship",4,-2,0,5,4,9],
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
  ["Lantern Gallery",2,0,0,11,11,42],
  ["Folded Switchyard",3,0,0,9,9,24],
];

const SUMMARIES = [
  "Three cells in a line illustrate the shortest pulse in the founding collection. Follow the center cell while the two ends exchange axes.",
  "Four rings take turns filling and emptying around an open cross. Build the entire three-generation return into a single enclosure so visitors can compare its four quarters.",
  "Track a five-cell ship as it folds and moves one square diagonally. Its little wake gives visitors a scale for the larger westbound ships.",
  "Fit a two-beat exchange into four columns and four rows. This enclosure lets visitors see how six tightly packed cells can turn into a surprisingly different second phase.",
  "Build a two-beat clock using at most six starting cells. Beside the other four-square specimen, the placement of the changing corners should make its rhythm recognizable.",
  "Stage a short pulse where two corners face one another. The four-square window makes each birth and disappearance easy to locate.",
  "Set a pair of small ends on opposite diagonals and look for a pulse between them. The extra row and column give this specimen a longer reach than the four-square clocks.",
  "Spread a two-beat exchange across a wider field using only twelve starting cells. Give visitors a sparse pulse they can follow across the empty center.",
  "Fit a two-phase oscillator between the low walls of an eight-by-five enclosure. Make the second phase visibly rearrange the population so a visitor can trace the exchange along the shelf.",
  "Compose a two-beat exchange in a five-column enclosure with room to grow upward. Visitors should be able to compare a tall pulse with the neighboring low one.",
  "Find a three-beat turn that starts with at most twelve cells. A peak above the starting allowance gives visitors a distinct middle moment to catch.",
  "Fit a three-generation relay inside six columns and seven rows. Give the eye a corner from which to follow the changes around the bend.",
  "Launch a ship two columns west over four updates. The smallest westbound dock makes a good place to watch a leading edge disappear and form again.",
  "Arrange a three-beat exchange in an upright eight-by-nine field. Start with fourteen cells or fewer so visitors can distinguish the supports from the working center.",
  "Build a period-three motion inside a seven-square frame. Use its close boundaries to make the difference between the middle two generations easy to see.",
  "Fill an eight-square enclosure with a three-step oscillator. This roomier companion to the seven-square field lets visitors compare how two pulses use their corners.",
  "Squeeze four distinct generations into a starting box just six cells across. Visitors should be able to follow the return without mistaking the second phase for the start.",
  "Make a four-beat oscillator with a spare opening of at most twelve cells. The seven-square frame leaves gaps where visitors can watch the middle phases grow.",
  "Send a ship west from the broadest of the three westbound docks. Its four-phase passage gives visitors a larger hull to compare with the other two.",
  "Send a ship two columns west from a six-column berth. Give the gallery a middleweight hull to set between its small and heavy travelers.",
  "Shape a five-beat pulse inside an eight-square window with at most sixteen starting cells. An open center gives visitors a landmark as the sides move.",
  "Turn a five-generation exchange through a shallow eight-by-seven field. A bend in the arrangement helps distinguish its return from the square five-beat specimen.",
  "Build a six-generation oscillator in an eight-square pen. Let visitors pick out the midpoint before following the second half back to the start.",
  "Find a seven-beat rhythm that works across a wide, low enclosure. Its prime period gives the gallery an exchange that cannot be assembled from shorter repeating clocks.",
  "Fit eight phases through a passage just five columns wide at the start. That narrow entrance gives visitors a tall specimen to compare with the square eight-beat enclosure.",
  "Pack an eight-beat oscillator into seven columns and seven rows. A dense middle phase gives this square specimen a different profile from its narrow neighbor.",
  "Carry nine beats along a corridor up to sixteen cells wide. Give visitors a stretch of open ground across which they can track the busiest phase.",
  "Find a ten-generation exchange with room for forty cells at the start. Visitors should be able to tell the halfway arrangement from the true return.",
  "Build a single eleven-beat oscillator in the larger seventeen-square field. Its long prime cycle rewards a visitor who steps through the changes around its center.",
  "Make a twelve-step return in a thirteen-square window. Give visitors a working center whose twelfth step brings every part back together.",
  "Compress fourteen generations into a starting rectangle only seven by six. The contrast between its small entrance and long cycle makes this a close study in pacing.",
  "Make a fifteen-beat oscillator that enters the enclosure only three cells wide. The long thin beginning gives visitors an anchor while the pattern unfolds sideways.",
  "Use the largest enclosure for a full twenty-two-beat return. Give visitors a sequence worth stepping through from the first local change to the final reunion.",
  "Watch four ribbed arms take turns around the open hub of a two-beat oscillator. The two-frame study exposes the cells that keep its frame in place.",
  "Follow three beats through the folded corners of a nine-square junction. This reference shows how a collection of small supports can sustain a single interacting orbit.",
];

const TIERS = {
  starter: { points: 1, peak: 6, active: 4, distance: 14, minutes: 8, model: 'light' },
  standard: { points: 3, peak: 14, active: 6, distance: 14, minutes: 20, model: 'standard' },
  showcase: { points: 6, peak: 22, active: 16, distance: 14, minutes: 45, model: 'heavy' },
};

function tierFor(n) {
  if (n === 2 || (n >= 24 && n <= 33 && n !== 25)) return 'showcase';
  if (n === 35 || n === 11 || n === 12 || (n >= 14 && n <= 25)) return 'standard';
  return 'starter';
}

export function buildAllItems() {
  return TARGETS.map(([name, period, dx, dy, max_width, max_height, max_population], index) => {
    const id = IDS[index];
    const number = index + 1;
    const reserved = number < 4 || number > 33;
    const tier = tierFor(number);
    const {points, peak, active, distance, minutes, model} = TIERS[tier];
    const slot = `patterns/${id}.json`;
    const kind = dx || dy ? 'spaceship' : 'oscillator';
    const spec = {kind, period, max_width, max_height, max_population};
    if (kind === 'spaceship') Object.assign(spec, {dx, dy});
    spec.quality = {peak, active, distance};
    const motion = kind === 'oscillator' ? 'in place' : `with drift (${dx}, ${dy})`;
    const needs = [
      `First repeat after exactly ${period} generations, ${motion}.`,
      `Start within ${max_width} × ${max_height} with at most ${max_population} live cells.`,
      `Reach at least ${peak} live cells in one phase and change at least ${active} sites over the full cycle.`,
      `Keep at least ${distance}% cell-set distance from every exhibited orbit.`,
      'Stay in the working area and evolve as one interacting object.',
    ];
    const why = {
      starter: `A short ${period}-step trace can be checked by hand within the ${max_width} × ${max_height} opening.`,
      standard: `Selecting a compact starting phase and checking the changing sites takes several ${period}-step trials.`,
      showcase: `Search several interacting designs, then inspect the peak and changing sites through all ${period} phases.`,
    }[tier];
    const detail = {
      summary: SUMMARIES[index], tier, effort: {minutes, model, why},
      preview: reserved ? `thumbs/${id}.svg` : `thumbs/slot-${id}.svg`, needs,
    };
    const brief = `${tier[0].toUpperCase() + tier.slice(1)} enclosure. ${detail.summary}

${needs.slice(0, 4).join(' ')} See docs/QUALITY.md and docs/FORMAT.md.`;
    const acceptance = `One UTF-8 JSON file of at most 4,096 bytes at ${slot}. ${needs.join(' ')} Exact copies at any phase, turn or reflection fail. Run node tools/desk-check/local.mjs ${slot}.`;
    return {
      item_id: id, title: name, brief, acceptance, slot_path: slot, check_kind: 'auto',
      points: reserved ? 0 : points, depends_on: [], spec, detail,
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
