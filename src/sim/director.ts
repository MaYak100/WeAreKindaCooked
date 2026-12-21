import { DIFFICULTY, SIZES, type Size, type Window } from '../config/game';
import { BOSSES, OWN, WILDCARDS, WILDCARD_CHANCE, type Move, type Unique } from '../config/bosses';
import { BOSS_TEXT } from '../config/bossText';
import { MODULES, freeOf, moduleDef, sizesOf } from '../config/modules';
import { resolveKnobs, type Atk } from '../attacks/engine';
import { clamp } from '../core/math';
import type { Rng } from '../core/rng';
import type { BossId } from '../core/types';
import type { CastInfo } from './record';

/** What the director needs from the host. */
export interface DirectorHost {
  now: number;
  rng: Rng;
  /** Publish an attack. Returns its duration in seconds. */
  launch(e: Omit<Atk, 'id'>, name: string): { id: number; dur: number };
}

interface Active {
  id: number; mod: string; name: string; size: Size; excl: string[]; rev: boolean;
  /** Start, the moment it leaves the screen, and the correction of its time in the budget. */ from: number; end: number; free: number;
  /** Its budget is given back. It may still be on the screen: then it is on top of the budget. */ out: boolean;
  /** Runs until the boss dies: scenery, not counted. */ persistent: boolean;
}
interface Pick { m: Unique; unique: boolean; size: Size }
const costOf = (s: Size) => DIFFICULTY.sizes[s].cost;

const MODULE_NAMES: Record<string, string> = {
  ring: 'Ring Wave', walls: 'Walls', portwall: 'Open Ports', tidal: 'Tidal Wave', comb: 'Comb', grid: 'Cut Grid', beams: 'Rotating Beams', star: 'Beam Star',
  cut: 'Freezing Cut', cone: 'Front Cone', sniper: 'Sniper Lock', stream: 'Bullet Stream', rain: 'Bullet Rain', zip: 'Zip Bomb', turret: 'Planted Nodes',
  boomer: 'Boomerangs', bounce: 'Bouncers', blade: 'Orbit Blade', select: 'Select & Delete', queue: 'Process Queue', mark: 'Mark', stalker: 'Stalker Zone',
  homing: 'Homing Missiles', worm: 'Worm', islands: 'Safe Islands', radar: 'Radar', leash: 'Leash', vise: 'Vise', edge: 'Pistons', shrink: 'Shrink',
  gravity: 'Gravity', popups: 'Pop-ups', belts: 'Conveyor', charge: 'Charge',
};
export const moveName = (m: Move) => m.name ?? MODULE_NAMES[m.mod] ?? m.mod;

/** Decides which attack runs when. All tuning comes from DIFFICULTY, MODULES and BOSSES. */
export class Director {
  phase = 0;
  mirror = false;
  /** Everything that holds budget or is still on the screen. Usually the same, the window dial pulls the two apart. */
  private active: Active[] = [];
  private readyAt = 0;
  private cooldown = new Map<string, number>();
  private last = '';
  /** What the running normal attack will share the full budget with. */
  private company: Size = 'back';
  /** A phase has begun: the next cast is the boss's own attack that was not seen the longest. */
  private debut = true;
  /** When each of the boss's own attacks was cast last, in casts. */
  private seenAt = new Map<Unique, number>();
  private casts = 0;
  private history: { e: Omit<Atk, 'id'>; name: string; size: Size }[] = [];
  private sinceUnique = 0;
  /** Attack lab: this move in this size is always on the screen, the boss builds everything else around it by the normal rules. */
  private focus: Unique | null = null;
  private focusSize: Size = 'normal';
  /** Attack lab: casts of the rated attack, its release time while it is being tuned, and the last one that gave its budget back. */
  readonly focusIds = new Set<number>();
  focusFree: number | null = null;
  freed = 0;
  /** How long attacks hold their budget. The lab turns it while the fight runs; a lone attack is shown without it. */
  window: Window;
  /** Balance statistics: told about every cast and the moment it gives its budget back. */
  listener: { cast(c: CastInfo): void; free(id: number, now: number): void } | null = null;

  get load() { return this.active.reduce((s, a) => s + (a.persistent || a.out ? 0 : costOf(a.size)), 0); }
  get budget() { return DIFFICULTY.budget(this.tier); }
  /** What holds budget now. */
  get layers() { return this.active.filter((a) => !a.persistent && !a.out).map((a) => ({ id: a.id, name: a.name, size: a.size, cost: costOf(a.size), dur: a.end - a.from })); }
  /** What gave its budget back and is still on the screen. */
  tails(now: number) { return this.active.filter((a) => !a.persistent && a.out && now < a.end).map((a) => ({ id: a.id, name: a.name, size: a.size, cost: costOf(a.size) })); }
  /** Budget price of everything on the screen. */
  seen(now: number) { return this.active.reduce((s, a) => s + (a.persistent || now >= a.end ? 0 : costOf(a.size)), 0); }

  constructor(private boss: BossId, private tier: number, private bodies: number) { this.window = DIFFICULTY.window(tier); }

  /** A new phase: it opens with the boss's own attack that was not seen the longest. Returns what the phase call names. */
  setPhase(i: number, now: number, lull: number): string {
    this.phase = i;
    this.debut = !this.focus;
    this.readyAt = now + lull;
    const def = BOSSES[this.boss], text = BOSS_TEXT[this.boss];
    if (def.mirror !== undefined && i >= def.mirror && !this.mirror) { this.mirror = true; if (i === def.mirror) return text.mirror ?? ''; }
    const u = this.oldest()[0];
    return u ? text.own[def.own.indexOf(u)] : '';
  }
  /** The boss's own attacks, the one not seen the longest first: casts since it was seen, times its weight, so a rare one is not always the oldest. */
  private oldest() {
    const late = (u: Unique) => (this.casts - (this.seenAt.get(u) ?? -1)) * (u.w ?? 1);
    return [...BOSSES[this.boss].own].sort((a, b) => late(b) - late(a));
  }
  /** Attack lab, before the fight starts. */
  rehearse(u: Unique, size: Size) {
    // Mirroring is not a cast of its own: the whole fight is mirrored.
    if ('meta' in u && u.meta === 'mirror') { this.mirror = true; return; }
    this.focus = u;
    this.focusSize = size;
  }
  /** Attacks with no natural end survive a wipe. */
  persistentIds() { return this.active.filter((a) => a.persistent).map((a) => a.id); }
  cleared(keep: number[]) { this.active = this.active.filter((a) => keep.includes(a.id)); }
  delay(until: number) { this.readyAt = Math.max(this.readyAt, until); }

  /** Seconds this attack holds its budget. */
  private holds(a: Active) {
    const free = this.focusFree !== null && this.focusIds.has(a.id) ? this.focusFree : a.free;
    return DIFFICULTY.holds(Math.max(0.2, a.end - a.from - free), this.window, moduleDef(a.mod).steady);
  }
  /** Gives budget back and forgets what is gone. */
  expire(now: number) {
    for (const a of this.active) {
      if (a.persistent || a.out || now < a.from + this.holds(a)) continue;
      a.out = true;
      if (this.focusIds.has(a.id)) this.freed = a.id;
      this.listener?.free(a.id, now);
    }
    this.active = this.active.filter((a) => a.persistent || !a.out || now < a.end);
  }

  update(h: DirectorHost, rage: number) {
    const { now, rng } = h;
    this.expire(now);
    if (now < this.readyAt || this.load >= this.budget) return;
    const move = this.choose(rng, now);
    if (!move) return;
    this.cast(h, move, rage);
    if (move.size === 'normal') this.company = rng.chance(0.5) ? 'normal' : 'back';
    if (move.m === this.focus) this.focusIds.add(this.active[this.active.length - 1].id);
    this.readyAt = now + DIFFICULTY.stagger;
  }

  /** Something that is not just a background is on the screen and not on its way out. */
  private lead(now: number) { return this.active.some((a) => !a.persistent && !a.out && now < a.end && a.size !== 'back'); }

  private fits(mod: string, size: Size, now: number, budget: number, ignoreCd = false) {
    if (this.load + costOf(size) > budget || (size === 'back' && !this.lead(now))) return false;
    if (!ignoreCd && (this.cooldown.get(mod) ?? 0) > now) return false;
    // What must not overlap must not overlap on the screen, whoever holds the budget.
    const seen = this.active.filter((a) => a.persistent || now < a.end);
    if (seen.some((a) => a.mod === mod && !a.persistent)) return false;
    return !moduleDef(mod).excl?.some((g) => seen.some((a) => a.excl.includes(g)));
  }

  /** The sizes a move could be cast in right now, with their chances. */
  private sizes(u: Unique, unique: boolean, now: number, budget: number, ignoreCd = false): { size: Size; w: number }[] {
    if ('meta' in u) {
      if (u.meta === 'regenerate') return this.active.some((a) => a.rev) ? [] : this.past().filter((q) => this.fits(q.e.mod, q.size, now, budget, true)).map((q) => ({ size: q.size, w: 1 }));
      return u.meta === 'plugins' && this.borrowed(now, budget).length ? [{ size: 'normal', w: 1 }] : [];
    }
    const all = sizesOf(u), h = DIFFICULTY.heavyChance, w = { back: 1, normal: 1 - h, heavy: h };
    // A boss's own attack is never just a background, unless it is made to be one.
    return all.filter((s) => !(unique && s === 'back' && all.length > 1 && !u.back) && this.fits(u.mod, s, now, budget, ignoreCd)).map((s) => ({ size: s, w: w[s] }));
  }

  private choose(rng: Rng, now: number): Pick | null {
    const def = BOSSES[this.boss], empty = !this.active.some((a) => !a.persistent);
    let budget = this.budget;
    if (this.debut) {
      // The debut of a phase: the own attack not seen the longest, as big as the budget allows.
      const u = this.oldest()[0];
      if (!u) this.debut = false;
      else {
        const can = this.sizes(u, true, now, budget, true);
        if (!can.length && !empty) return null;
        this.debut = false;
        return { m: u, unique: true, size: can.at(-1)?.size ?? ('mod' in u ? sizesOf(u)[0] : 'normal') };
      }
    }
    const f = this.focus;
    let avoid: string[] = [], not = '';
    // While the last cast is still leaving the screen the others fill the place, as they would in the game.
    if (f && !this.active.some((a) => this.focusIds.has(a.id))) {
      if ('meta' in f) {
        const can = this.sizes(f, true, now, budget, true);
        if (can.length) return { m: f, unique: true, size: rng.pick(can).size };
      } else if (this.focusSize !== 'back' || this.lead(now)) {
        return empty || this.fits(f.mod, this.focusSize, now, budget, true) ? { m: f, unique: true, size: this.focusSize } : null; // or wait for a place
      } else {
        // A background needs something to lie under: pick a lead that leaves room for it.
        budget -= costOf('back');
        avoid = moduleDef(f.mod).excl ?? []; not = f.mod;
      }
    }
    // With the full budget a normal attack gets either a second normal one or backgrounds. It was decided when it started.
    const pair = this.lead(now) && budget === costOf('normal') * 2 && !this.active.some((a) => a.size === 'heavy' && !a.out), want = this.company;
    if (pair && want === 'normal' && this.load > costOf('normal')) return null; // wait until the old background is gone
    const pool: (Pick & { w: number })[] = [];
    const add = (m: Unique, unique: boolean, w: number) => {
      if ('mod' in m && (m.mod === not || moduleDef(m.mod).excl?.some((g) => avoid.includes(g)))) return;
      const all = this.sizes(m, unique, now, budget), wanted = pair ? all.filter((q) => q.size === want) : all, can = wanted.length ? wanted : all;
      if (can.length) pool.push({ m, unique, w, size: rng.weighted(can, (q) => q.w).size });
    };
    // The boss's own attacks become more likely the longer none of them was seen; together they weigh the same however many there are.
    const own = ((OWN.base + this.sinceUnique * OWN.grow) * OWN.share) / def.own.reduce((s, m) => s + (m.w ?? 1), 0);
    for (const m of def.own) add(m, true, own * (m.w ?? 1));
    for (const m of def.shared) if (m.mod !== this.last) add(m, false, m.w ?? 1);
    if (rng.chance(WILDCARD_CHANCE)) add(rng.pick(WILDCARDS), false, 99);
    const picked = pair ? pool.filter((p) => p.size === want) : pool, from = picked.length ? picked : pool;
    return from.length ? rng.weighted(from, (p) => p.w) : null;
  }

  /** Attack lab: play exactly this move now, at a fixed intensity. Returns the module that was cast. */
  castOnly(h: DirectorHost, u: Unique, intensity: number, size: Size) {
    this.active = [];
    this.window = { mul: 1, shift: 0 };
    this.cooldown.clear();
    const mark = () => this.focusIds.add(this.active[this.active.length - 1].id);
    this.mirror = 'meta' in u && u.meta === 'mirror';
    const shared = BOSSES[this.boss].shared;
    let m: Unique = u;
    if (this.mirror) m = h.rng.pick(shared.filter((s) => !moduleDef(s.mod).noMirror));
    // Regenerate needs something to rewind: first the original, then the same attack backwards.
    if ('meta' in u && u.meta === 'regenerate' && !this.history.length) m = h.rng.pick(shared.filter((s) => moduleDef(s.mod).reversible));
    else if ('meta' in u && u.meta === 'regenerate') { this.cast(h, { m: u, unique: true, size }, 0, intensity); this.history = []; mark(); return; }
    this.cast(h, { m, unique: false, size }, 0, intensity);
    mark();
    if ('mod' in u && u.mod === 'dark') this.cast(h, { m: h.rng.pick(shared), unique: false, size: 'normal' }, 0, intensity); // darkness alone is not an attack
  }

  private cast(h: DirectorHost, pick: Pick, rage: number, fixed?: number) {
    const { rng } = h;
    this.sinceUnique = pick.unique ? 0 : this.sinceUnique + 1;
    if (pick.unique) this.seenAt.set(pick.m, this.casts);
    this.casts++;
    let intensity = DIFFICULTY.intensity(this.tier, this.phase) + rage * 0.08 + rng.range(-0.06, 0.06);
    if (fixed !== undefined) intensity = fixed;
    let mx = 0, m: Move, name: string;

    if ('meta' in pick.m) {
      name = this.ownName(pick.m);
      if (pick.m.meta === 'regenerate') {
        const past = this.past(), same = past.filter((q) => q.size === pick.size && this.fits(q.e.mod, q.size, h.now, 99, true));
        if (past.length) {
          const q = rng.pick(same.length ? same : past);
          // Same seed, anchors and host decisions: literally the same attack, backwards.
          this.launch(h, { ...q.e, t: 0, rev: 1, d: structuredClone(q.e.d) }, name, q.size, DIFFICULTY.free, true);
          return;
        }
        m = { mod: 'ring' };
      } else {
        const ids = this.borrowed(h.now, 99);
        m = { mod: ids.length ? rng.pick(ids) : 'ring' };
        mx = 1;
      }
    } else {
      m = pick.m;
      name = this.ownName(m) || moveName(m);
      if (m.faces?.length) m = { ...m, knobs: { ...m.knobs, ...rng.pick(m.faces) } };
    }
    const def = moduleDef(m.mod);
    if (this.mirror && !def.noMirror) mx = 1;
    if (def.maxTier) intensity = Math.min(intensity, DIFFICULTY.intensity(def.maxTier, this.phase));
    const p = resolveKnobs(def, m.knobs, clamp(intensity, 0, 1.2), rng, mx ? SIZES[Math.max(0, SIZES.indexOf(pick.size) - 1)] : pick.size);
    this.launch(h, { mod: m.mod, t: 0, seed: rng.seed(), p, bi: rng.int(0, this.bodies - 1), d: { k: {} }, mx: mx || undefined }, name, pick.size, freeOf(m), pick.unique);
  }

  /** What Plugins may steal from the others. */
  private borrowed(now: number, budget: number) { return Object.keys(MODULES).filter((id) => !MODULES[id].noMirror && !MODULES[id].noBorrow && this.fits(id, 'normal', now, budget, true)); }
  /** What Regenerate could rewind. */
  private past() { return this.history.filter((q) => MODULES[q.e.mod]?.reversible && !q.e.rev && !q.e.p.ret); }
  /** The name of one of the boss's own attacks; empty for anything else. */
  private ownName(m: Unique) { return BOSS_TEXT[this.boss].own[BOSSES[this.boss].own.indexOf(m)] ?? ''; }

  private launch(h: DirectorHost, e: Omit<Atk, 'id'>, name: string, size: Size, free: number, unique = false) {
    const def = moduleDef(e.mod);
    const r = h.launch(e, name);
    // What stays until the players clear it is, for the director, gone `stays` seconds after its warning.
    const dur = def.stays !== undefined ? Math.min(r.dur, (e.p.tele ?? 0) + def.stays) : r.dur;
    const persistent = !isFinite(dur);
    this.active.push({ id: r.id, mod: e.mod, name, size, excl: def.excl ?? [], rev: !!e.rev, from: h.now, end: h.now + dur, free, out: false, persistent });
    this.listener?.cast({ id: r.id, mod: e.mod, name, size, from: h.now, end: h.now + dur, unique, rev: !!e.rev, mirror: !!e.mx, persistent });
    this.cooldown.set(e.mod, persistent ? Infinity : h.now + Math.min(dur, 6) + (def.cd ?? 1.5));
    this.last = e.mod;
    if (!e.rev) { this.history.push({ e, name, size }); if (this.history.length > 8) this.history.shift(); }
  }
}
