/**
 * Deterministic RNG (sfc32). Whole state is four uint32s, so it serializes into a save exactly.
 * Same seed => same stream on every browser.
 */
export type RngState = [number, number, number, number];

export class Rng {
  s: RngState;

  constructor(seed: number | RngState) {
    if (Array.isArray(seed)) { this.s = [...seed] as RngState; return; }
    // SplitMix32 to expand one seed into four well-mixed words.
    let x = seed >>> 0;
    const next = () => {
      x = (x + 0x9e3779b9) >>> 0;
      let z = x;
      z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
      z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
      return (z ^ (z >>> 16)) >>> 0;
    };
    this.s = [next(), next(), next(), next()];
    for (let i = 0; i < 12; i++) this.nextU32(); // warm up
  }

  /** Independent child stream from a base seed and a salt (one per combat, per map, ...). */
  static derive(seed: number, salt: number): Rng {
    return new Rng((Math.imul(seed ^ 0x5bd1e995, 0x27d4eb2d) ^ Math.imul(salt + 0x165667b1, 0x9e3779b1)) >>> 0);
  }

  nextU32(): number {
    let [a, b, c, d] = this.s;
    const t = (((a + b) >>> 0) + d) >>> 0;
    d = (d + 1) >>> 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) >>> 0;
    c = ((c << 21) | (c >>> 11)) >>> 0;
    c = (c + t) >>> 0;
    this.s = [a >>> 0, b, c, d];
    return t;
  }

  /** Float in [0, 1). */
  next(): number { return this.nextU32() / 4294967296; }

  /** Integer in [min, max) without modulo bias. */
  range(min: number, max: number): number {
    if (max <= min) return min;
    const span = max - min;
    const limit = 4294967296 - (4294967296 % span);
    let r: number;
    do { r = this.nextU32(); } while (r >= limit);
    return min + (r % span);
  }

  chance(p: number): boolean { return this.next() < p; }
  pick<T>(list: readonly T[]): T { return list[this.range(0, list.length)]; }

  shuffle<T>(list: T[]): void {
    for (let i = list.length - 1; i > 0; i--) {
      const j = this.range(0, i + 1);
      [list[i], list[j]] = [list[j], list[i]];
    }
  }

  weightedIndex(weights: readonly number[]): number {
    const total = weights.reduce((s, w) => s + Math.max(0, w), 0);
    if (total <= 0) return 0;
    let roll = this.range(0, total);
    for (let i = 0; i < weights.length; i++) {
      roll -= Math.max(0, weights[i]);
      if (roll < 0) return i;
    }
    return weights.length - 1;
  }
}
