# Life Zoo test fixture fix

The symmetry test's distinct-pattern example, the format guide example, and the first optional witness all share the orbit of the merged piece in `patterns/z004.json`. The tests used the live catalog as their duplicate baseline and expected those examples to pass. The checker correctly rejected them as copies.

- The CLI, symmetry, format guide, and independent oracle tests now use temporary catalogs built from a shared test-owned list of three seed patterns. The format guide test still reads the published example and its real enclosure spec.
- The witness test starts with the same three seed fixtures and adds each of the 30 optional witnesses as it passes. This preserves the checks for exact enclosure limits and coexistence across all 33 patterns.
- The live catalog test validates every occupied enclosure against its real spec and checks it for duplicates among the other shipped pieces. It makes no assumption about which enclosures are occupied.

`npm test` reproduced three failures before the fix. After the fix it exited with status 0 with 60 passed, zero failed, and 13 skipped. The test run used a PATH without Git to honor the no-Git constraint, so the 13 Git-dependent tests used their existing skip guards. Output is in `/tmp/life-zoo-tests-after.log`.

The live catalog test also passed against an empty temporary catalog and a fully occupied temporary catalog of 33 valid fixtures.
