import { Rng } from './rng';

export type NodeType = 'duel' | 'elite' | 'event' | 'shop' | 'rest' | 'treasure' | 'boss';
export interface MapNode { row: number; col: number; type: NodeType; next: number[]; encounterId?: string }
export interface ActMap { rows: number; cols: number; nodes: MapNode[]; bossIndex: number }

export const startNodes = (m: ActMap) => m.nodes.map((n, i) => (n.row === 0 ? i : -1)).filter((i) => i >= 0);

/**
 * Layered DAG: `paths` random walks climb row by row, each step moving -1/0/+1 columns. A step that would
 * cross an existing edge between the same two rows is rejected, so paths never visually intersect.
 * Row 0 = duel, middle row = treasure, last row = rest, no elite/rest before row 5,
 * and elite/rest/shop never follow the same type on an edge.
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

const WEIGHTED: NodeType[] = ['duel', 'event', 'elite', 'rest', 'shop'];
const WEIGHTS = [45, 22, 16, 12, 5];
const special = (t: NodeType) => t === 'elite' || t === 'rest' || t === 'shop';

function assignTypes(m: ActMap, rng: Rng) {
  const parents = new Map<number, number[]>();
  m.nodes.forEach((n, i) => n.next.forEach((x) => { if (!parents.has(x)) parents.set(x, []); parents.get(x)!.push(i); }));
  const treasureRow = Math.floor(m.rows / 2) + 1;
  const order = m.nodes.map((_, i) => i).sort((a, b) => m.nodes[a].row - m.nodes[b].row);
  for (const idx of order) {
    const n = m.nodes[idx];
    if (n.type === 'boss') continue;
    if (n.row === 0) { n.type = 'duel'; continue; }
    if (n.row === treasureRow) { n.type = 'treasure'; continue; }
    if (n.row === m.rows - 1) { n.type = 'rest'; continue; }
    const pTypes = (parents.get(idx) ?? []).map((p) => m.nodes[p].type);
    for (let attempt = 0; attempt < 20; attempt++) {
      const t = WEIGHTED[rng.weightedIndex(WEIGHTS)];
      if ((t === 'elite' || t === 'rest') && n.row < 5) continue;
      if (special(t) && pTypes.includes(t)) continue;
      if (t === 'rest' && n.row === m.rows - 2) continue;
      n.type = t;
      break;
    }
  }
}
