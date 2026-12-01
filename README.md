# Life Zoo

Life Zoo is an animated collection of oscillators and spaceships in Conway’s Game of Life. Every specimen begins as one small JSON file and earns a place in the zoo by passing a deterministic proof of its period, movement and ability to evolve as one object.

## Visit the zoo locally

Use Node 22 or newer. There are no packages to install.

```sh
npm run registry -- --no-history
npm run serve
```

Open `http://localhost:8080/`. Every enclosure has a live preview and a permanent fragment link, for example `#z003`. Select a specimen to play, pause, step, reset or read its live cell coordinates. Each enclosure includes a phase register, a specimen image and its maker. Open enclosures show a sketch, a tier and an effort estimate. The Pages workflow generates the index and thumbnails with contributor credit from repository history. The browser then serves the static files directly.

## Add a pattern

**Your name on a Life Zoo enclosure label**

The zoo shows your public handle beside the accepted starting pattern where visitors watch its cells change. The credit stays with that pattern and appears on your contributor page.

1. Pick an open enclosure on the [Life Zoo desk](https://loopfunder.com/help-build/life-zoo). The 30 contribution enclosures run from `z004` to `z033`.
2. Read its item in `desk/items/` and read the [quality floor](docs/QUALITY.md), then use the [format guide](docs/FORMAT.md) to write the one pattern file.
3. Run `node tools/desk-check/local.mjs patterns/z004.json` with your own enclosure ID. Look for `ACCEPTED:`.
4. Open a pull request titled with that ID and add only the one file. Use the public `lease_ref` on the Lease line, or leave it blank.

See [contribution rules](CONTRIBUTING.md) and [private security reporting](SECURITY.md).

## Maintainer checks

```sh
npm test
node tools/desk-check/make-items.mjs
```

`tools/desk-check/` verifies the exact orbit using the trusted item on the base branch. The gate extracts just the contribution as data, and the final step checks the verdict. `tools/registry/` collects the merged patterns and their authors for `index.html` and `src/`.

Configure Pages with GitHub Actions as its source. Require the `desk-check` status and require the pull request branch to be up to date before merging so the duplicate comparison uses the current collection. Keep repository permissions read-only for the checks and let the desk App merge through the API. The Pages workflow skips private repositories.

Code is Apache-2.0 under [LICENSE](LICENSE). Patterns use CC BY 4.0 under [LICENSE-PATTERNS](LICENSE-PATTERNS). See [NOTICE](NOTICE) for seed and reference credits.
