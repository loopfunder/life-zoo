import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';

test('the collection provides a portable social card using shipped artwork', () => {
  const home = new URL('../index.html', import.meta.url);
  const markup = readFileSync(home, 'utf8');
  const image = markup.match(/property="og:image" content="(\.\/src\/[^"]+)"/)?.[1];
  assert.ok(image, 'expected a relative social preview image');
  assert.ok(statSync(new URL(image, home)).size <= 200_000);
  assert.match(markup, /name="twitter:card" content="summary_large_image"/);
});
