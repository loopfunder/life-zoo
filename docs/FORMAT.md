# Life Zoo pattern format

Claim an open enclosure on the Help Build desk. Its work item in `desk/items/` names your file and the exact target. Your pull request adds that one file. Use the item ID as the pull request title. The desk trims surrounding whitespace before comparing the title.

Read the [quality floor and worked examples](QUALITY.md) before choosing a starting phase.

## One complete example

Lantern Gallery is the zoo’s starter teaching specimen. Step its two phases to see the four arms exchange cells around the central opening. Its orbit is reserved. Choose another geometry for an open enclosure.

```json
{
  "id": "z034",
  "title": "Lantern Gallery",
  "rows": [
    "....o.o....",
    "..o..o..o..",
    "...o.o.o...",
    ".ooo.o.ooo.",
    ".....o.....",
    "ooooo.ooooo",
    ".....o.....",
    ".ooo.o.ooo.",
    "...o.o.o...",
    "..o..o..o..",
    "....o.o...."
  ]
}
```

## Fields

| Field | What to write |
| --- | --- |
| `id` | The enclosure ID must equal the filename without `.json`. Contribution slots run from `z004` through `z033`. The other IDs belong to the zoo’s reference collection. |
| `title` | A name of 1–60 Unicode characters (counting code points). Use letters, combining marks, numbers, internal ASCII spaces, straight or curly apostrophes, and ASCII hyphens. Include at least one letter or number. Leading or trailing spaces and all other punctuation, controls and Unicode default-ignorable characters are rejected. |
| `rows` | One to 32 strings, each one to 32 characters wide and all the same width. A lowercase `o` is live and a period `.` is empty. Include at least one live cell. |

Use exactly these three fields. The file must be a regular UTF-8 JSON file at most 4,096 bytes, with no leading byte order mark or NUL. Duplicate keys (even escaped), prototype-related keys `__proto__`, `constructor` and `prototype`, trailing data, invalid JSON numbers and nesting deeper than the root object plus its row array are rejected. The change must add only the named path, with mode `100644`. The local command checks the owner executable bit, and CI checks the stored file mode. Only the desk can remove a merged pattern.

Column `x` increases right, row `y` increases down. Empty outer rows and columns count towards the encoded 32 × 32 cap. The checker removes that padding before measuring the live starting box and sets its top-left corner to `(0, 0)`.

## What the checker proves

1. **Fits the base item.** The exact target comes from that item's base-branch `spec`. `max_width` and `max_height` bound the smallest axis-aligned rectangle containing the initial live cells. `max_population` bounds the initial live count. The general caps are 32 × 32 and 256 starting cells.
2. **Repeats at the right time and place.** Each cell has eight neighbors. A dead cell is born with exactly three live neighbors, and a live cell survives with two or three. Every update is simultaneous. The checker visits every integer generation through the required `period` (2–32), including its final generation. The full set of live cells must be the initial set translated by exactly `(dx, dy)` at that generation, and cannot match under **any** translation earlier. An `oscillator` requires `(0, 0)`, implicit in its spec. A `spaceship` has signed integers `dx` and `dy`, at least one nonzero, each between minus and plus the period. Rotation or reflection alone does not count as a return.
3. **Stays inside the working area.** From generation 0 through the first return, all live cells must have both coordinates in `[-16, 47]` relative to the cropped starting origin. This is an infinite-grid simulation with a rejection boundary. Births past that boundary cause rejection. A spaceship can keep traveling after its verified cycle.
4. **One interacting object.** Reject if the live cells of any phase can be split into two nonempty groups which stay nonempty, evolve on their own, and have disjoint union equal to the complete pattern at every future generation. Groups can exchange positions or have different periods. The proof starts at a least-populated phase because any permanent split reaches that phase. Births and survivals with exactly two neighbors identify cells that must be in the same group. For the remaining possible splits, the checker evolves both groups and looks for a repeated unordered partition at a cycle boundary in the pattern’s moving frame. Every tested split must fail to persist for the pattern to pass.
5. **Distinct in this zoo.** Any translation, quarter-turn, reflection, or combination of these eight orientations at any phase of an already merged orbit is a copy. IDs, titles and dead outer padding are ignored. The checker compares the candidate's phases to the initial phase of each merged pattern. Life commutes with these symmetries, so if two verified cycles are equivalent, the merged starting phase occurs in the candidate cycle up to those symmetries. A different oscillator or spaceship must have a different orbit.
6. **Within the verification budget.** Simulation, symmetry comparison and the separation proof have deterministic work charges. The candidate proof has a 12,000,000-unit budget. Comparing the starts of at most 35 trusted collection files has its own bounded budget. Exhaustion rejects the file as “too large to verify”. A compact pattern whose cells depend tightly on each other is easier to verify.

## Check it locally

```sh
node tools/desk-check/local.mjs patterns/z004.json
```

Substitute the ID of the enclosure you selected. A pass ends with a line beginning with `ACCEPTED:` and gives the measured period, drift if any, dimensions and initial population. The check reports the first obstruction on rejection. The local command verifies the file at its slot path and reads the other patterns and item limits in your checkout. The pull request gate separately checks the base snapshot, change list, file mode and title.

## Make a good pattern

- Use the enclosure illustration to understand its footprint and rhythm. Watch which sites actually change across the whole orbit before choosing a design.
- For tighter enclosures, inspect every phase of a candidate. Choose a phase that fits the starting box and population caps. For a spaceship, orient it so both signed components of travel match the item.
- For an oscillator search, evolve small starting grids for the requested number of generations. Save the first repeated cycle rather than its transient starting grid. Keep the shortest translations you see so you can discard false periods early.
- Catalogued mathematical patterns are welcome when they are new to the zoo and you have the right to submit them. Give discovery credit in the public contribution discussion when it is known. A low-period reference is [Alan Hensel’s collection as distributed with Golly](https://raw.githubusercontent.com/AlephAlpha/golly/master/Patterns/Life/Oscillators/low-period.rle).
