import type { Size } from '../config/game';
import type { DmgWire, NetPath } from '../net/messages';

/**
 * Balance statistics of one boss fight, gathered by the host and sent as one record (see worker/ and docs/attacks.md, "Statistics").
 * Raw events only: every cast with the moments it took and gave back its budget, every HP loss of every player, the boss HP every
 * second. Sums per attack, per size and per tier are made later in SQL. Bump RECORD_V when a column changes meaning.
 */
export const RECORD_V = 1;

/**
 * [id, mod, size, phase, t0, tFree, tEnd, alive, flags, name]. Times in seconds since the fight began; budget is held in [t0, tFree),
 * the attack is on the screen until tEnd. tFree may come after tEnd: the window dial can hold budget past the attack's own end.
 */
export type CastRow = [number, string, Size, number, number, number, number, number, number, string];
export const CAST_FLAG = { rev: 1, mirror: 2, unique: 4, persistent: 8 };
/** [t, slot, src, amount, kind]. src: attack id, -1 = the window edge. block: what a shield took, no HP was lost. */
export type DmgRow = [number, number, number, number, 'hit' | 'drain' | 'block'];
const KINDS = ['hit', 'drain', 'block'] as const;

export interface FightRecord {
  v: number; kind: 'fight'; build: string; mode: string;
  /** Random id of the run, `fight` counts its bosses from 1. */ run: string; fight: number;
  boss: string; tier: number; players: number;
  /** Players with bots, god mode or a forced boss/tier: keep them out of balance numbers. */ test: number;
  result: 'kill' | 'wipe' | 'left'; time: number;
  /** [slot, path, ms to get connected] of every guest. */ net: [number, NetPath, number][];
  casts: CastRow[]; dmg: DmgRow[];
  /** [t, boss HP], every second. */ hp: [number, number][];
}

export interface CastInfo { id: number; mod: string; name: string; size: Size; from: number; end: number; unique: boolean; rev: boolean; mirror: boolean; persistent: boolean }

const r2 = (v: number) => Math.round(v * 100) / 100;
const LIMIT = { casts: 600, dmg: 3000, hp: 1800 };

export class FightRecorder {
  private casts = new Map<number, CastRow>();
  private dmg: DmgRow[] = [];
  private hp: [number, number][] = [];
  private nextHp = 0;
  private slots = new Map<string, number>();

  constructor(
    private head: Pick<FightRecord, 'build' | 'mode' | 'run' | 'fight' | 'boss' | 'tier'>,
    /** Host clock of the moment the fight began. */ private start: number,
    private phase: () => number,
    private alive: () => number,
  ) {}

  private rel(t: number) { return r2(t - this.start); }
  slot(id: string) {
    let s = this.slots.get(id);
    if (s === undefined) { s = this.slots.size; this.slots.set(id, s); }
    return s;
  }

  cast(c: CastInfo) {
    if (this.casts.size >= LIMIT.casts) return;
    const flags = (c.rev ? CAST_FLAG.rev : 0) | (c.mirror ? CAST_FLAG.mirror : 0) | (c.unique ? CAST_FLAG.unique : 0) | (c.persistent ? CAST_FLAG.persistent : 0);
    const t0 = this.rel(c.from);
    // A persistent attack never holds budget: its window is empty. The end is filled in when it is known.
    this.casts.set(c.id, [c.id, c.mod, c.size, this.phase(), t0, c.persistent ? t0 : NaN, c.persistent ? NaN : this.rel(c.end), this.alive(), flags, c.name]);
  }
  /** The attack gave its budget back. */
  free(id: number, now: number) {
    const row = this.casts.get(id);
    if (row && isNaN(row[5])) row[5] = this.rel(now);
  }
  /** Wiped from the screen (ability, boss death): everything not kept ends now. */
  cleared(keep: number[], now: number) {
    const t = this.rel(now);
    for (const row of this.casts.values()) {
      if (keep.includes(row[0])) continue;
      if (isNaN(row[5]) || row[5] > t) row[5] = t;
      if (isNaN(row[6]) || row[6] > t) row[6] = t;
    }
  }
  /** A batch of HP losses reported by one player. */
  damage(id: string, rows: DmgWire[]) {
    const slot = this.slot(id);
    for (const w of rows) {
      if (this.dmg.length >= LIMIT.dmg) return;
      if (!Array.isArray(w) || w.length < 4 || !w.every((v) => typeof v === 'number' && isFinite(v))) continue;
      const kind = KINDS[w[3]];
      if (!kind || w[2] <= 0) continue;
      this.dmg.push([this.rel(w[0]), slot, Math.round(w[1]), r2(Math.min(w[2], 1000)), kind]);
    }
  }
  /** Called every host frame of the fight. */
  sample(now: number, hp: number) {
    if (now < this.nextHp || this.hp.length >= LIMIT.hp) return;
    this.nextHp = now + 1;
    this.hp.push([this.rel(now), Math.round(hp)]);
  }

  finish(result: FightRecord['result'], now: number, hp: number, players: number, test: number, net: [number, NetPath, number][]): FightRecord {
    this.nextHp = 0;
    this.sample(now, hp);
    const t = this.rel(now);
    const casts = [...this.casts.values()].map((row) => {
      const c = [...row] as CastRow;
      // Still holding budget or on the screen when the fight ended. Budget may be held after it left the screen (DIFFICULTY.window).
      if (isNaN(c[6])) c[6] = t;
      if (isNaN(c[5])) c[5] = t;
      return c;
    });
    return { v: RECORD_V, kind: 'fight', ...this.head, players, test, result, time: t, net, casts, dmg: this.dmg.sort((a, b) => a[0] - b[0]), hp: this.hp };
  }
}
