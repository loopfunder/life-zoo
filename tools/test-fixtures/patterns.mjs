import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const seedPatterns = [
  { id: 'z001', title: 'Blinker', rows: ['ooo'] },
  {
    id: 'z002',
    title: 'Pulsar',
    rows: [
      '..ooo...ooo..', '.............', 'o....o.o....o', 'o....o.o....o', 'o....o.o....o', '..ooo...ooo..',
      '.............', '..ooo...ooo..', 'o....o.o....o', 'o....o.o....o', 'o....o.o....o', '.............', '..ooo...ooo..',
    ],
  },
  { id: 'z003', title: 'Glider', rows: ['.o.', '..o', 'ooo'] },
];

export function makePatternDirectory(t, patterns) {
  const dir = mkdtempSync(join(tmpdir(), 'life-zoo-patterns-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const pattern of patterns) {
    writeFileSync(join(dir, `${pattern.id}.json`), JSON.stringify(pattern));
  }
  return dir;
}
