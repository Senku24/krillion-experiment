export const clamp = (x: number, lo = 0, hi = 1): number => (x > lo ? (x < hi ? x : hi) : lo); // NaN becomes lo
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (lo: number, hi: number, x: number): number => {
  const t = clamp((x - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};

/** Reads a per-zone table at a fractional zone. */
export function along(table: readonly number[], zone: number): number {
  const z = clamp(zone, 0, table.length - 1);
  const i = Math.min(Math.floor(z), table.length - 2);
  return lerp(table[i]!, table[i + 1]!, z - i);
}

/** The same for frequencies, which interpolate by ratio. */
export const alongHz = (table: readonly number[], zone: number): number => Math.exp(along(table.map(Math.log), zone));

/** Seeded random numbers, so a render can be repeated exactly. */
export class Rng {
  private state: number;
  constructor(seed: number) {
    this.state = seed >>> 0;
  }
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(lo: number, hi: number): number {
    return lerp(lo, hi, this.next());
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.next() * list.length)]!;
  }
}
