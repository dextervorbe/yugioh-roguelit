import { Rng } from './rng';

export type NodeType = 'duel' | 'elite' | 'event' | 'shop' | 'rest' | 'treasure' | 'boss';
export interface MapNode { row: number; col: number; type: NodeType; next: number[]; encounterId?: string }
export interface ActMap { rows: number; cols: number; nodes: MapNode[]; bossIndex: number }

export const startNodes = (m: ActMap) => m.nodes.map((n, i) => (n.row === 0 ? i : -1)).filter((i) => i >= 0);

/**
 * Layered DAG: `paths` random walks climb row by row, each step moving -1/0/+1 columns. A step that would
 * cross an existing edge between the same two rows is rejected, so paths never visually intersect.
 * Room types come from `assignTypes`.
 */
export function generateMap(rng: Rng, rows = 15, cols = 7, paths = 6): ActMap {
  const grid = new Map<string, number>();
  const m: ActMap = { rows, cols, nodes: [], bossIndex: -1 };
  const edges = new Set<string>();
  const nodeAt = (r: number, c: number) => {
    const k = r + ',' + c;
    if (!grid.has(k)) { m.nodes.push({ row: r, col: c, type: 'duel', next: [] }); grid.set(k, m.nodes.length - 1); }
    return grid.get(k)!;
  };

  let firstStart = -1;
  for (let p = 0; p < paths; p++) {
    let col = rng.range(0, cols);
    if (p === 1) while (col === firstStart && cols > 1) col = rng.range(0, cols);
    if (p === 0) firstStart = col;
    let cur = nodeAt(0, col);
    for (let r = 0; r < rows - 1; r++) {
      const options: number[] = [];
      for (let d = -1; d <= 1; d++) {
        const nc = col + d;
        if (nc < 0 || nc >= cols) continue;
        if (d === -1 && edges.has(`${r}:${col - 1}>${col}`)) continue;
        if (d === 1 && edges.has(`${r}:${col + 1}>${col}`)) continue;
        options.push(nc);
      }
      const next = options.length ? rng.pick(options) : col;
      edges.add(`${r}:${col}>${next}`);
      const nxt = nodeAt(r + 1, next);
      if (!m.nodes[cur].next.includes(nxt)) m.nodes[cur].next.push(nxt);
      cur = nxt; col = next;
    }
  }
  m.nodes.push({ row: rows, col: Math.floor(cols / 2), type: 'boss', next: [] });
  m.bossIndex = m.nodes.length - 1;
  for (const n of m.nodes) if (n.row === rows - 1) n.next.push(m.bossIndex);
  assignTypes(m, rng);
  return m;
}

/** Roughly Slay the Spire's Act 1 mix. */
const WEIGHTED: NodeType[] = ['duel', 'event', 'rest', 'elite', 'shop'];
const WEIGHTS = [50, 20, 12, 10, 8];
/** Rows 0..EARLY_ROWS-1 never hold an elite or a rest. */
const EARLY_ROWS = 4;
/** Longest run of duels and elites a route may have before one becomes an event. */
const MAX_FIGHTS_IN_A_ROW = 4;
const special = (t: NodeType) => t === 'elite' || t === 'rest' || t === 'shop';
const isFight = (t: NodeType) => t === 'duel' || t === 'elite';

/**
 * Rolls room types, then repairs routes. Fixed rows: row 0 duel, the treasure row, and the rest row before the boss.
 * Rolled rooms follow the placement rules in `allowed`. Afterwards every start-to-boss route is guaranteed a
 * mid-act rest and shop (the pre-boss rest row doesn't count), and no route has more than 4 fights in a row.
 */
function assignTypes(m: ActMap, rng: Rng) {
  const parents: number[][] = m.nodes.map(() => []);
  m.nodes.forEach((n, i) => n.next.forEach((x) => parents[x].push(i)));
  const treasureRow = Math.floor(m.rows / 2) + 1;
  const restRow = m.rows - 1;
  const fixed = (i: number) => { const r = m.nodes[i].row; return r === 0 || r === treasureRow || r >= restRow; };
  const order = m.nodes.map((_, i) => i).sort((a, b) => m.nodes[a].row - m.nodes[b].row);
  const assigned = new Set<number>();

  const allowed = (i: number, t: NodeType, siblingsMayMatch = false): boolean => {
    const n = m.nodes[i];
    if (fixed(i)) return false;
    if ((t === 'elite' || t === 'rest') && n.row < EARLY_ROWS) return false;
    if (t === 'shop' && Math.abs(n.row - treasureRow) === 1) return false;
    if (special(t) && (parents[i].some((p) => m.nodes[p].type === t) || n.next.some((c) => m.nodes[c].type === t))) return false;
    if (!siblingsMayMatch) {
      for (const p of parents[i]) for (const s of m.nodes[p].next) if (s !== i && assigned.has(s) && m.nodes[s].type === t) return false;
    }
    return true;
  };
  const roll = (i: number, siblingsMayMatch: boolean): NodeType | null => {
    const ok = WEIGHTED.map((t) => allowed(i, t, siblingsMayMatch));
    if (!ok.some(Boolean)) return null;
    return WEIGHTED[rng.weightedIndex(WEIGHTS.map((w, k) => (ok[k] ? w : 0)))];
  };

  for (const n of m.nodes) {
    if (n.row === 0) n.type = 'duel';
    else if (n.row === treasureRow) n.type = 'treasure';
    else if (n.row === restRow) n.type = 'rest';
  }
  for (const i of order) {
    if (!fixed(i)) m.nodes[i].type = roll(i, false) ?? roll(i, true) ?? 'duel';
    assigned.add(i);
  }

  for (const want of ['rest', 'shop'] as const) {
    const counts = (i: number) => m.nodes[i].type === want && m.nodes[i].row < restRow;
    for (let guard = 0; guard < m.nodes.length; guard++) {
      // Routes that never pass the wanted room: `into` counts them from any start to a node, `out` from a node to the boss.
      const into = m.nodes.map(() => 0), out = m.nodes.map(() => 0);
      for (const i of order) into[i] = counts(i) ? 0 : (m.nodes[i].row === 0 ? 1 : parents[i].reduce((s, p) => s + into[p], 0));
      for (const i of [...order].reverse()) out[i] = counts(i) ? 0 : (i === m.bossIndex ? 1 : m.nodes[i].next.reduce((s, c) => s + out[c], 0));
      if (into[m.bossIndex] === 0) break;
      // Prefer converting a duel. Fall back to an event, then an elite, only when no duel on a broken route can legally change.
      let best = -1;
      search: for (const from of ['duel', 'event', 'elite'] as NodeType[]) {
        for (const relaxed of [false, true]) {
          for (const i of order) {
            if (m.nodes[i].type !== from || !allowed(i, want, relaxed)) continue;
            if (best < 0 || into[i] * out[i] > into[best] * out[best]) best = i;
          }
          if (best >= 0 && into[best] * out[best] > 0) break search;
          best = -1;
        }
      }
      if (best < 0) break;
      m.nodes[best].type = want;
    }
  }

  const run = m.nodes.map(() => 0);
  for (const i of order) {
    const n = m.nodes[i];
    if (!isFight(n.type) || i === m.bossIndex) continue;
    run[i] = 1 + Math.max(0, ...parents[i].map((p) => run[p]));
    if (run[i] > MAX_FIGHTS_IN_A_ROW) { n.type = 'event'; run[i] = 0; }
  }
}
