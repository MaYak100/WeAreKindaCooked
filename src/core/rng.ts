/** Small seeded RNG (mulberry32). Same seed => same sequence on every client. */
export class Rng {
  private s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  /** Integer in [a, b]. */
  int(a: number, b: number) { return Math.floor(this.range(a, b + 1)); }
  sign() { return this.next() < 0.5 ? -1 : 1; }
  chance(p: number) { return this.next() < p; }
  angle() { return this.next() * Math.PI * 2; }
  pick<T>(arr: readonly T[]): T { return arr[Math.floor(this.next() * arr.length)]; }
  seed() { return Math.floor(this.next() * 4294967296) >>> 0; }
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  weighted<T>(arr: readonly T[], w: (t: T) => number): T {
    let sum = 0;
    for (const a of arr) sum += w(a);
    let r = this.next() * sum;
    for (const a of arr) { r -= w(a); if (r <= 0) return a; }
    return arr[arr.length - 1];
  }
}
