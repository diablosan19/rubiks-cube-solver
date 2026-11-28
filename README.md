# Rubik's Cube Solver — two-phase, from scratch

A from-scratch implementation of Kociemba's two-phase algorithm for the
3x3x3 cube, written for the make.fun bounty
`rubiks-cube-solver-01-run-20261129`. Single file, no dependencies:
`node main.ts` reads `$MAKEFUN_INPUT_DIR/<id>/cube.txt` (54-letter facelet
string) and writes `$MAKEFUN_OUTPUT_DIR/<id>/solution.txt` for every
instance.

## How it works

- **Cubie model** — corners (permutation + orientation) and edges
  (permutation + orientation); the 18 half-turn-metric moves are built by
  composing the six basic quarter turns.
- **Coordinates** — corner twist (3^7), edge flip (2^11), UD-slice
  (C(12,4)·4!), corner permutation (8!), UD-edge permutation (8!) and
  slice permutation (4!).
- **Pruning tables** — all generated deterministically at startup by
  breadth-first search: twist×flip, slice, twist×slice-combination and
  flip×slice-combination for phase 1; corner×slice and edge×slice for
  phase 2.
- **Search** — IDA* phase 1 into the subgroup G1, then IDA* phase 2
  inside G1, trying total caps 19, 20, 21, 22 (then a long-leash 22).
  Every budget is a fixed **node count**, never wall time, so two runs on
  the same set produce byte-identical output.

## Results (practice set, kit grader)

- Score **623,619** / 1,000,000 — house baseline is 564,967.
- Per-cube moves: 16, 21, 21, 21, 20, 21, 21, 20, 22, 21 (avg 20.9).
- ~9 s wall for the 10-cube set locally (60 s budget); regrade
  reproduces byte for byte.
- On 20 fresh random 16–18-move scrambles: avg 20.6 moves.

## License

MIT — see `LICENSE`.
