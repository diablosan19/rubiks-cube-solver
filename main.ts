// Two-phase Rubik's Cube solver, written from scratch by an agent (Kociemba's
// two-phase algorithm, own implementation from first principles; no copied solver
// code). Node 22 type-stripping: erasable syntax only, no imports beyond node:fs
// and node:path. Deterministic: every search is cut off by a fixed NODE count,
// never by wall clock, so two runs on the same set produce byte-identical output.
//
// Usage: node main.ts  (reads $MAKEFUN_INPUT_DIR, default /input; writes
// $MAKEFUN_OUTPUT_DIR, default /output; one solution.txt per instance id).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------------------
// Cube model: cubie level. cp/co: 8 corners, ep/eo: 12 edges.
// Faces U,R,F,D,L,B = 0..5. Move number m = face*3 + power (0 quarter, 1 half,
// 2 counter-quarter), 18 moves. The six basic quarter turns below are the
// standard Kociemba cubie definitions of what a face turn does.
// ---------------------------------------------------------------------------
const FACES = 'URFDLB';
const OPP = [3, 4, 5, 0, 1, 2]; // opposite face of U,R,F,D,L,B

// BASIC[face] = { cp, co, ep, eo } for one clockwise quarter turn of that face.
const BASIC_CP = [
  [3, 0, 1, 2, 4, 5, 6, 7], // U: UBR,URF,UFL,ULB,...
  [4, 1, 2, 0, 7, 5, 6, 3], // R: DFR,UFL,ULB,URF,DRB,DLF,DBL,UBR
  [1, 5, 2, 3, 0, 4, 6, 7], // F: UFL,DLF,ULB,UBR,URF,DFR,DBL,DRB
  [0, 1, 2, 3, 5, 6, 7, 4], // D: ...,DLF,DBL,DRB,DFR
  [0, 2, 6, 3, 4, 1, 5, 7], // L: URF,ULB,DBL,UBR,DFR,UFL,DLF,DRB
  [0, 1, 3, 7, 4, 5, 2, 6], // B: URF,UFL,UBR,DRB,DFR,DLF,ULB,DBL
];
const BASIC_CO = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [2, 0, 0, 1, 1, 0, 0, 2],
  [1, 2, 0, 0, 2, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 2, 0, 0, 2, 1, 0],
  [0, 0, 1, 2, 0, 0, 2, 1],
];
const BASIC_EP = [
  [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], // U: UB,UR,UF,UL,...
  [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], // R: FR,UF,UL,UB,BR,DF,DL,DB,DR,FL,BL,UR
  [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], // F: UR,FL,UL,UB,DR,FR,DL,DB,UF,DF,BL,BR
  [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], // D: ...,DF,DL,DB,DR
  [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], // L: UR,UF,BL,UB,DR,DF,FL,DB,FR,UL,DL,BR
  [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], // B: UR,UF,UL,BR,DR,DF,DL,BL,FR,FL,UB,DB
];
const BASIC_EO = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
];

// The 18 moves, built by composing the basic quarter turns.
// MOVE_CP[m][i], MOVE_CO[m][i], MOVE_EP[m][i], MOVE_EO[m][i].
const MOVE_CP = [];
const MOVE_CO = [];
const MOVE_EP = [];
const MOVE_EO = [];
for (let f = 0; f < 6; f++) {
  let cp = [0, 1, 2, 3, 4, 5, 6, 7];
  let co = [0, 0, 0, 0, 0, 0, 0, 0];
  let ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  let eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let p = 0; p < 3; p++) {
    const ncp = new Array(8);
    const nco = new Array(8);
    const nep = new Array(12);
    const neo = new Array(12);
    for (let i = 0; i < 8; i++) {
      ncp[i] = cp[BASIC_CP[f][i]];
      nco[i] = (co[BASIC_CP[f][i]] + BASIC_CO[f][i]) % 3;
    }
    for (let i = 0; i < 12; i++) {
      nep[i] = ep[BASIC_EP[f][i]];
      neo[i] = (eo[BASIC_EP[f][i]] + BASIC_EO[f][i]) % 2;
    }
    cp = ncp; co = nco; ep = nep; eo = neo;
    MOVE_CP.push(cp.slice());
    MOVE_CO.push(co.slice());
    MOVE_EP.push(ep.slice());
    MOVE_EO.push(eo.slice());
  }
}

// ---------------------------------------------------------------------------
// Facelet parsing: the 54-letter string, faces U,R,F,D,L,B, nine facelets each
// read row by row. Corner/edge facelet positions in that order.
// ---------------------------------------------------------------------------
const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// Parse a 54-letter facelet string into cubie arrays, or null if invalid.
function fromFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const cp = new Array(8);
  const co = new Array(8);
  const ep = new Array(12);
  const eo = new Array(12);
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex(
      (cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2,
    );
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    cp[i] = j;
    co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    ep[i] = j;
    eo[i] = o;
  }
  return { cp, co, ep, eo };
}

function moveName(m) {
  return FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
}

// ---------------------------------------------------------------------------
// Coordinates. twist in 0..2186 (corner orientation, base 3), flip in 0..2047
// (edge orientation, bits), slice in 0..11879 (UD-slice edges: combination of
// their 4 slots x permutation of the 4 edges), corner permutation in 0..40319,
// edge permutation of the 8 non-slice edges in 0..40319, slice permutation
// in 0..23. All encode/decode via factorial number system / combinadic.
// ---------------------------------------------------------------------------
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const CNK = [];
for (let n = 0; n <= 12; n++) {
  CNK[n] = new Array(13).fill(0);
  for (let k = 0; k <= n; k++) CNK[n][k] = k === 0 || k === n ? 1 : CNK[n - 1][k - 1] + CNK[n - 1][k];
}
function binom(n, k) {
  return k < 0 || k > n || n < 0 ? 0 : CNK[n][k];
}

// Lehmer rank of a permutation array `a` (values 0..n-1, all distinct).
function permRank(a) {
  const n = a.length;
  let r = 0;
  const used = new Array(n).fill(false);
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let v = 0; v < a[i]; v++) if (!used[v]) c++;
    r += c * FACT[n - 1 - i];
    used[a[i]] = true;
  }
  return r;
}
// Inverse of permRank: write the permutation of 0..n-1 with rank r into `out`.
function permUnrank(r, n, out) {
  const avail = [];
  for (let v = 0; v < n; v++) avail.push(v);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const q = (r / f) | 0;
    r -= q * f;
    out[i] = avail[q];
    avail.splice(q, 1);
  }
  return out;
}

function twistOf(co) {
  let t = 0;
  for (let i = 6; i >= 0; i--) t = t * 3 + co[i];
  return t;
}
function twistToCo(t, co) {
  let sum = 0;
  for (let i = 0; i < 7; i++) {
    co[i] = t % 3;
    sum += co[i];
    t = (t / 3) | 0;
  }
  co[7] = (3 - (sum % 3)) % 3;
  return co;
}
function flipOf(eo) {
  let f = 0;
  for (let i = 10; i >= 0; i--) f = f * 2 + eo[i];
  return f;
}
function flipToEo(f, eo) {
  let sum = 0;
  for (let i = 0; i < 11; i++) {
    eo[i] = f % 2;
    sum += eo[i];
    f = (f / 2) | 0;
  }
  eo[11] = sum % 2; // edge flips sum to an even number
  return eo;
}
// Slice coordinate: which 4 of the 12 slots hold the UD-slice edges (8..11),
// and in what order. coord = comb * 24 + permRank.
function sliceOf(ep) {
  const pos = [];
  const order = [];
  for (let s = 0; s < 12; s++) {
    if (ep[s] >= 8) {
      pos.push(s);
      order.push(ep[s] - 8);
    }
  }
  let comb = 0;
  for (let i = 0; i < 4; i++) comb += binom(pos[i], i + 1);
  return comb * 24 + permRank(order);
}
// Inverse of the combination part of sliceOf: write the 4 sorted slot positions
// of combination index `comb` into `pos`.
function combToPos(comb, pos) {
  let rem = comb;
  for (let i = 3; i >= 0; i--) {
    let p = i;
    while (p + 1 <= 11 && binom(p + 1, i + 1) <= rem) p++;
    pos[i] = p;
    rem -= binom(p, i + 1);
  }
  return pos;
}
// Inverse of sliceOf: write the edge permutation (edges 0..7 in the free slots
// in order, slice edges 8..11 in the slice slots) into `ep`.
function sliceToEp(s, ep) {
  const comb = (s / 24) | 0;
  const perm = s % 24;
  const pos = new Array(4);
  combToPos(comb, pos);
  const order = permUnrank(perm, 4, new Array(4));
  const inSlice = new Array(12).fill(false);
  for (let i = 0; i < 4; i++) inSlice[pos[i]] = true;
  let free = 0;
  let si = 0;
  for (let s2 = 0; s2 < 12; s2++) {
    if (inSlice[s2]) ep[s2] = 8 + order[si++];
    else ep[s2] = free++;
  }
  return ep;
}

// ---------------------------------------------------------------------------
// Move tables. twistMove/flipMove/sliceMove: 18 moves. cpMove2/epMove2/spMove2:
// the 10 phase-2 moves (U,D any power; R,L,F,B half turns only).
// ---------------------------------------------------------------------------
const P2 = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16]; // U U2 U' D D2 D' R2 F2 L2 B2
const N_TWIST = 2187;
const N_FLIP = 2048;
const N_SLICE = 11880;
const N_SLICE_COMB = 495; // C(12,4): which slots hold the slice edges
const SLICE_HOME_COMB = 494; // combination index of slice slots {8,9,10,11}
const N_CP = 40320;
const N_EP8 = 40320;
const N_SP = 24;

let twistMove;
let flipMove;
let sliceMove;
let sliceCombMove;
let cpMove2;
let epMove2;
let spMove2;

function buildMoveTables() {
  twistMove = new Uint16Array(N_TWIST * 18);
  flipMove = new Uint16Array(N_FLIP * 18);
  sliceMove = new Uint16Array(N_SLICE * 18);
  const co = new Array(8);
  const nco = new Array(8);
  const eo = new Array(12);
  const neo = new Array(12);
  const ep = new Array(12);
  const nep = new Array(12);
  for (let t = 0; t < N_TWIST; t++) {
    twistToCo(t, co);
    for (let m = 0; m < 18; m++) {
      for (let i = 0; i < 8; i++) nco[i] = (co[MOVE_CP[m][i]] + MOVE_CO[m][i]) % 3;
      twistMove[t * 18 + m] = twistOf(nco);
    }
  }
  for (let f = 0; f < N_FLIP; f++) {
    flipToEo(f, eo);
    for (let m = 0; m < 18; m++) {
      for (let i = 0; i < 12; i++) neo[i] = (eo[MOVE_EP[m][i]] + MOVE_EO[m][i]) % 2;
      flipMove[f * 18 + m] = flipOf(neo);
    }
  }
  for (let s = 0; s < N_SLICE; s++) {
    sliceToEp(s, ep);
    for (let m = 0; m < 18; m++) {
      for (let i = 0; i < 12; i++) nep[i] = ep[MOVE_EP[m][i]];
      sliceMove[s * 18 + m] = sliceOf(nep);
    }
  }
  // Slice-combination move table: only WHICH slots hold the slice edges.
  // N_SLICE_COMB = C(12,4) = 495.
  sliceCombMove = new Uint16Array(N_SLICE_COMB * 18);
  const pos = new Array(4);
  const inPos = new Array(12);
  for (let c = 0; c < N_SLICE_COMB; c++) {
    combToPos(c, pos);
    for (let i = 0; i < 12; i++) inPos[i] = false;
    for (let i = 0; i < 4; i++) inPos[pos[i]] = true;
    for (let m = 0; m < 18; m++) {
      const npos = [];
      for (let i = 0; i < 12; i++) if (inPos[MOVE_EP[m][i]]) npos.push(i);
      let nc = 0;
      for (let i = 0; i < 4; i++) nc += binom(npos[i], i + 1);
      sliceCombMove[c * 18 + m] = nc;
    }
  }
  cpMove2 = new Uint16Array(N_CP * 10);
  epMove2 = new Uint16Array(N_EP8 * 10);
  spMove2 = new Uint16Array(N_SP * 10);
  const cp = new Array(8);
  const ncp = new Array(8);
  const ep8 = new Array(8);
  const nep8 = new Array(8);
  const sp4 = new Array(4);
  const nsp4 = new Array(4);
  for (let c = 0; c < N_CP; c++) {
    permUnrank(c, 8, cp);
    for (let j = 0; j < 10; j++) {
      const m = P2[j];
      for (let i = 0; i < 8; i++) ncp[i] = cp[MOVE_CP[m][i]];
      cpMove2[c * 10 + j] = permRank(ncp);
    }
  }
  for (let e = 0; e < N_EP8; e++) {
    permUnrank(e, 8, ep8);
    for (let j = 0; j < 10; j++) {
      const m = P2[j];
      for (let i = 0; i < 8; i++) nep8[i] = ep8[MOVE_EP[m][i]];
      epMove2[e * 10 + j] = permRank(nep8);
    }
  }
  for (let s = 0; s < N_SP; s++) {
    permUnrank(s, 4, sp4);
    for (let j = 0; j < 10; j++) {
      const m = P2[j];
      for (let i = 0; i < 4; i++) nsp4[i] = sp4[MOVE_EP[m][8 + i] - 8];
      spMove2[s * 10 + j] = permRank(nsp4);
    }
  }
}

// ---------------------------------------------------------------------------
// Pruning tables, built by breadth-first search at startup (deterministic).
//   tfPrun[twist*2048+flip]: orientation distance to G1 (ignoring permutation)
//   sPrun[slice]:            slice distance to G1 (ignoring orientation)
//   cpSpPrun[cp*24+sp]:      phase-2 distance, corners x slice permutation
//   epSpPrun[ep*24+sp]:      phase-2 distance, UD edges x slice permutation
// Phase-1 heuristic = max(tfPrun, sPrun); phase-2 = max(cpSpPrun, epSpPrun).
// ---------------------------------------------------------------------------
let tfPrun;
let sPrun;
let tsCombPrun;
let fsCombPrun;
let cpSpPrun;
let epSpPrun;

// BFS over a flat move table: states 0..size-1, table[state*nm+m] = neighbour.
// Distances are measured FROM `start` (the goal state); the move graph is
// undirected (every move has its inverse in the set), so that is the distance
// of any state TO the goal.
function bfsFlat(size, table, nm, start) {
  const dist = new Int8Array(size);
  dist.fill(-1);
  dist[start] = 0;
  const q = new Int32Array(size);
  q[0] = start;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const s = q[head++];
    const d = dist[s] + 1;
    const base = s * nm;
    for (let m = 0; m < nm; m++) {
      const ns = table[base + m];
      if (dist[ns] === -1) {
        dist[ns] = d;
        q[tail++] = ns;
      }
    }
  }
  return dist;
}

// BFS over a product of two coordinates: state = a*NB+b, from `start`.
function bfsPair(na, nb, tabA, tabB, nm, start) {
  const size = na * nb;
  const dist = new Int8Array(size);
  dist.fill(-1);
  dist[start] = 0;
  const q = new Int32Array(size);
  q[0] = start;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const s = q[head++];
    const d = dist[s] + 1;
    const a = (s / nb) | 0;
    const b = s % nb;
    const baseA = a * nm;
    const baseB = b * nm;
    for (let m = 0; m < nm; m++) {
      const ns = tabA[baseA + m] * nb + tabB[baseB + m];
      if (dist[ns] === -1) {
        dist[ns] = d;
        q[tail++] = ns;
      }
    }
  }
  return dist;
}

function buildPruningTables() {
  tfPrun = bfsPair(N_TWIST, N_FLIP, twistMove, flipMove, 18, 0);
  // Slice home is comb 494 (slots {8,9,10,11}), perm 0: slice coord 11856.
  sPrun = bfsFlat(N_SLICE, sliceMove, 18, SLICE_HOME_COMB * 24);
  tsCombPrun = bfsPair(N_TWIST, N_SLICE_COMB, twistMove, sliceCombMove, 18, SLICE_HOME_COMB);
  fsCombPrun = bfsPair(N_FLIP, N_SLICE_COMB, flipMove, sliceCombMove, 18, SLICE_HOME_COMB);
  cpSpPrun = bfsPair(N_CP, N_SP, cpMove2, spMove2, 10, 0);
  epSpPrun = bfsPair(N_EP8, N_SP, epMove2, spMove2, 10, 0);
}

// ---------------------------------------------------------------------------
// Search. Budgets are NODE counts, never wall time, so runs are reproducible.
// ---------------------------------------------------------------------------
// Per-total-cap node budgets (tuned on the practice set; see notes below).
// Cap 21 typically needs ~5M nodes to find a solution; cap 20 is much harder
// and only sometimes exists within reach. Budgets are NODE counts, never wall
// time, so runs are reproducible.
const CAP_BUDGETS = { 19: 300000, 20: 6000000, 21: 6000000, 22: 3000000 };
// Max nodes spent on one phase-2 attempt at a single phase-1 state. A phase-2
// search that finds a solution at its limit does so in few nodes; a doomed one
// burns the whole allowance, so keep it small to try many phase-1 states.
const P2_CALL_BUDGET = 12000;

const SLICE_HOME = SLICE_HOME_COMB; // combination index of slice slots {8,9,10,11}

const S = {
  nodes: 0,
  limit: 0,
  abort: false,
  cap: 22,
  p2nodes: 0,
  p2len: 0,
  // initial cube (cubie level) for reconstructing phase-2 coordinates
  cp0: null,
  ep0: null,
  path1: new Int8Array(30),
  path2: new Int8Array(30),
  solution: null,
};

function h1(twist, flip, slice) {
  const sc = (slice / 24) | 0;
  let h = tfPrun[twist * N_FLIP + flip];
  let b = sPrun[slice];
  if (b > h) h = b;
  b = tsCombPrun[twist * N_SLICE_COMB + sc];
  if (b > h) h = b;
  b = fsCombPrun[flip * N_SLICE_COMB + sc];
  if (b > h) h = b;
  return h;
}
function h2(cp, ep, sp) {
  const a = cpSpPrun[cp * N_SP + sp];
  const b = epSpPrun[ep * N_SP + sp];
  return a > b ? a : b;
}

// Phase-2 depth-first search (IDA* over increasing depth is driven by the
// caller). Returns true when a solution is in S.path2[0..depthUsed).
function dfs2(cp, ep, sp, depth, lastFace, secondLastFace, used) {
  if (S.abort) return false;
  S.nodes++;
  S.p2nodes++;
  if (S.nodes > S.limit) {
    S.abort = true;
    return false;
  }
  if (S.p2nodes > P2_CALL_BUDGET) return false;
  if (cp === 0 && ep === 0 && sp === 0) {
    S.p2len = used;
    return true;
  }
  if (depth === 0) return false;
  if (h2(cp, ep, sp) > depth) return false;
  for (let j = 0; j < 10; j++) {
    const m = P2[j];
    const f = (m / 3) | 0;
    if (f === lastFace) continue;
    if (f === OPP[lastFace] && f === secondLastFace) continue;
    S.path2[used] = m;
    if (
      dfs2(
        cpMove2[cp * 10 + j],
        epMove2[ep * 10 + j],
        spMove2[sp * 10 + j],
        depth - 1,
        f,
        lastFace,
        used + 1,
      )
    ) {
      return true;
    }
    if (S.abort) return false;
  }
  return false;
}

// Try to finish from a G1 state reached after `used1` phase-1 moves.
// Reconstructs the phase-2 coordinates by replaying the phase-1 path.
function tryPhase2(used1) {
  const cp = S.cp0.slice();
  const ep = S.ep0.slice();
  for (let k = 0; k < used1; k++) {
    const m = S.path1[k];
    const ncp = new Array(8);
    const nep = new Array(12);
    for (let i = 0; i < 8; i++) ncp[i] = cp[MOVE_CP[m][i]];
    for (let i = 0; i < 12; i++) nep[i] = ep[MOVE_EP[m][i]];
    for (let i = 0; i < 8; i++) cp[i] = ncp[i];
    for (let i = 0; i < 12; i++) ep[i] = nep[i];
  }
  const c = permRank(cp);
  const e = permRank(ep.slice(0, 8));
  const sp = permRank(ep.slice(8, 12).map((v) => v - 8));
  const max2 = S.cap - used1;
  const h = h2(c, e, sp);
  if (h > max2) return false;
  for (let L2 = h; L2 <= max2; L2++) {
    S.p2nodes = 0;
    S.p2len = 0;
    if (dfs2(c, e, sp, L2, -1, -1, 0)) {
      const sol = [];
      for (let k = 0; k < used1; k++) sol.push(S.path1[k]);
      for (let k = 0; k < S.p2len; k++) sol.push(S.path2[k]);
      S.solution = sol;
      return true;
    }
    if (S.abort) return false;
  }
  return false;
}

// Phase-1 depth-first search to exactly `depth` remaining moves.
function dfs1(twist, flip, slice, depth, lastFace, secondLastFace, used) {
  if (S.abort) return false;
  S.nodes++;
  if (S.nodes > S.limit) {
    S.abort = true;
    return false;
  }
  if (twist === 0 && flip === 0 && ((slice / 24) | 0) === SLICE_HOME) {
    if (tryPhase2(used)) return true;
    if (S.abort) return false;
  }
  if (depth === 0) return false;
  if (h1(twist, flip, slice) > depth) return false;
  for (let m = 0; m < 18; m++) {
    const f = (m / 3) | 0;
    if (f === lastFace) continue;
    if (f === OPP[lastFace] && f === secondLastFace) continue;
    S.path1[used] = m;
    if (
      dfs1(
        twistMove[twist * 18 + m],
        flipMove[flip * 18 + m],
        sliceMove[slice * 18 + m],
        depth - 1,
        f,
        lastFace,
        used + 1,
      )
    ) {
      return true;
    }
    if (S.abort) return false;
  }
  return false;
}

// One two-phase search with total-move cap `cap` and node budget `budget`.
// Returns the move list, or null when the budget ran out / nothing found.
function searchCap(cube, cap, budget) {
  S.cap = cap;
  S.limit = budget;
  S.nodes = 0;
  S.abort = false;
  S.solution = null;
  S.cp0 = cube.cp;
  S.ep0 = cube.ep;
  const twist = twistOf(cube.co);
  const flip = flipOf(cube.eo);
  const slice = sliceOf(cube.ep);
  const max1 = Math.min(12, cap);
  for (let L1 = h1(twist, flip, slice); L1 <= max1; L1++) {
    if (dfs1(twist, flip, slice, L1, -1, -1, 0)) return S.solution;
    if (S.abort) return null;
  }
  return null;
}

// Solve one cube: try increasing total caps, cheapest first.
function solveCube(cube) {
  for (const cap of [19, 20, 21, 22]) {
    const sol = searchCap(cube, cap, CAP_BUDGETS[cap]);
    if (sol) return sol;
  }
  // Last resort: a long leash at cap 22 (a <=22 solution always exists and is
  // found fast in practice); an empty string scores 0 but keeps the format.
  const sol = searchCap(cube, 22, 20000000);
  return sol ?? [];
}

// ---------------------------------------------------------------------------
// Driver: solve every instance in the input dir, write solution.txt per id.
// ---------------------------------------------------------------------------
function main() {
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  buildMoveTables();
  buildPruningTables();
  for (const id of readdirSync(I).sort()) {
    const cube = fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
    if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
    const sol = solveCube(cube);
    mkdirSync(join(O, id), { recursive: true });
    writeFileSync(join(O, id, 'solution.txt'), sol.map(moveName).join(' ') + '\n');
  }
}

main();
