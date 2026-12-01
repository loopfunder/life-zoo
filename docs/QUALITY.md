# Choosing a Life Zoo pattern

Watch the entire cycle before submitting a pattern. A large starting rectangle can hide a tiny pulse. Look for a change that someone can follow on the observation bench, such as the two corners that exchange cells, a line of births crossing a gap, or the expanding blades of a Pulsar.

| Minimum | Starter | Standard | Showcase |
| --- | ---: | ---: | ---: |
| Most live cells seen in a single phase | 6 | 14 | 22 |
| Different grid positions that change during one cycle | 4 | 6 | 16 |
| Distance from each exhibited orbit | 14% | 14% | 14% |
| Points per open enclosure | 1 | 3 | 6 |

The enclosure also specifies the exact period, signed drift, maximum initial population and maximum starting width and height. A later phase may grow larger. Every phase must fit the 64 × 64 working area. All the live cells must belong to a single interacting pattern. Placing a second oscillator beside the first fails the interaction proof even if the two together clear every number in the table. [File format](FORMAT.md)

**Peak population** measures how much of the pattern there is to see at its fullest. **Changing sites** count the distinct positions at which a cell is born or dies. A site that switches on and off five times counts once. An occupied site that stays alive throughout counts zero. On a spaceship the final step lands in the next copy of the starting phase at the required displacement. Positions stay fixed on the grid while the ship moves through them.

**Distance** measures how many live positions two specimens have in common. For each orbit, take its least populated phase. Ties use the lexicographically first normalized symmetry key, so changing the starting phase cannot select a more convenient drawing. Trim empty margins and align the top-left corners. Compare the candidate with each peer in all eight rotations and reflections. For the closest alignment, divide the number of positions occupied by just one specimen by the number occupied by either. At least 14 in every 100 positions must differ. A result of 10% misses the floor by four percentage points. Edit the working geometry and verify the period again. Padding the file or changing the title has no effect.

## Reading three specimens

- **Starter.** Lantern Gallery expands and contracts around four arms in two beats. At the other extreme, the Blinker swings through four changing sites but has only three live cells at its peak. It falls three cells short. [Lantern Gallery](../patterns/z034.json)
- **Standard.** Folded Switchyard returns through three distinct phases within a nine-square starting enclosure. Step the pattern to see which cells stay in place while the switches turn. [Folded Switchyard](../patterns/z035.json)
- **Showcase.** The Pulsar starts with 48 live cells. Its next two phases have 56 and 72. The four quarters together change 64 different sites in three steps. Symmetry is welcome when the changes within it are worth watching. [Pulsar](../patterns/z002.json)

## Six calibration files

Both columns contain repeating, interacting Life patterns. The rejected studies obey the older period and enclosure rules. Each falls short on a specific feature visible during playback.

| Tier | Passing study | Shortfall |
| --- | --- | --- |
| Starter | Pinwheel Exchange reaches 12 cells and changes 24 sites over two beats. [Rows](../test/fixtures/orbits/z008.json) | The three-cell line reaches only half the six-cell peak. [Rows](../test/fixtures/orbits/lazy-z008.json) |
| Standard | Three Corner Relay reaches 22 cells and changes 12 sites in three beats. [Rows](../test/fixtures/orbits/z016.json) | Static Junction peaks at 20 cells, but only three sites change. It needs three more changing sites. [Rows](../test/fixtures/orbits/lazy-z035.json) |
| Showcase | Seven Night Bridge changes 16 sites across its seven beats and peaks at 33 cells. [Rows](../test/fixtures/orbits/z024.json) | Short Three Beat changes 22 sites yet reaches only 16 live cells in one phase. It needs six more at its peak. [Rows](../test/fixtures/orbits/lazy-z002.json) |

Run `node --test test/quality.test.mjs` to reproduce the six verdicts against fixed reference data.

## Verification budget

A submission is at most 4,096 bytes and starts with at most 256 cells in a 32 × 32 box. The interaction and orbit proof, including the peak and changing-site counts, has a 12,000,000-unit budget. For at most 32 transitions, the activity counter visits each live cell on each side of the transition once. The separate representative-phase calculation has a 12,000,000-unit budget for the candidate and another per reference. There are at most 35 catalogue IDs. Each reference takes at most 32 evolution steps. The final overlap check uses eight orientations and at most 256 reference cells per orientation because the smallest phase cannot exceed the initial population. Exhausting a verification budget rejects the submission.

## Check an enclosure

Read the item's `spec.quality` for its three limits. Save the pattern at its exact slot path and run the local check from the project root, substituting the enclosure you chose.

```sh
node tools/desk-check/local.mjs patterns/z005.json
```

A passing line begins with `ACCEPTED:`. A quality rejection names the measurement, minimum and shortfall. A distance rejection names the other enclosure as well. A locally passing orbit can become a duplicate if another contributor gets there first. The pull request checks the item and current neighbours from the trusted base checkout.

**Your name on a Life Zoo enclosure label**  
The zoo shows your public handle beside the accepted starting pattern where visitors watch its cells change. The credit stays with that pattern and appears on your contributor page.

## Founding collection

The base branch records the original IDs, SHA-256 digests and enclosure specs in [the legacy register](../desk/legacy.json). During publication, a byte-identical archived pattern keeps its historical admission. It remains visible and counts in copy and distance comparisons. A new file in a reopened enclosure has to meet the current floor. The Blinker and Glider stay as historical demonstrations. Lantern Gallery, Folded Switchyard and Pulsar are the three worked tier references.
