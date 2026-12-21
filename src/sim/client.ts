import { ARENA, CAR, LAP, NET, PAD, PLAYER, STRIKE } from '../config/game';
import { ABILITIES, UPGRADES, upgradeDef, type AbilityId } from '../config/upgrades';
import { Frame, Live, hazDist, instantiate, sampleAll, type Running, type SampleCtx } from '../attacks';
import { clamp, hypot, lerp, lerpAngle, TAU, wrapAngle } from '../core/math';
import type { PlayerInfo, RunPhase, RunSummary, Vec } from '../core/types';
import { FLAG, type BossState, type CarWire, type DmgWire, type Msg, type PState } from '../net/messages';
import { BossPath } from './bossPath';
import { baseStats, buildStats, bumpCars, newCar, repel, stepCar, type Bounds, type Car, type CarInput, type CarStats } from './car';
import { emitEnt, receiveEnts, type EntView } from './ents';

/** Things that happened, for visuals, UI and sound. */
export type GameEvent =
  | { e: 'run'; phase: RunPhase; tier: number; boss?: BossState; sum?: RunSummary; offers?: string[]; until: number; time: number }
  | { e: 'roster' }
  | { e: 'phase'; i: number; name: string }
  | { e: 'attack'; mod: string; name: string; x: number; y: number }
  | { e: 'strike'; x: number; y: number; big: boolean; mod: string }
  | { e: 'clear'; by?: string }
  | { e: 'hit'; x: number; y: number; shield: boolean }
  | { e: 'remoteHit'; id: string; x: number; y: number }
  | { e: 'drain' }
  | { e: 'dead' | 'alive' | 'out'; id: string; x: number; y: number; by?: string }
  | { e: 'boost'; id: string; x: number; y: number; power: number }
  | { e: 'bump'; x: number; y: number; power: number }
  | { e: 'shove'; body: number; power: number }
  | { e: 'lap'; id: string; body: number }
  | { e: 'wall'; x: number; y: number; power: number }
  | { e: 'ability'; id: AbilityId }
  /** A ring of a player's colour growing to `r` (Ctrl+Z where it left and landed, System Restore's reach). */
  | { e: 'pulse'; id: string; x: number; y: number; r: number }
  | { e: 'picked'; n: number; of: number }
  | { e: 'deny'; why: string };

/** Damage source id for "left the window". */
export const OUTSIDE = -1;

export interface Remote {
  id: string; state: PState;
  buf: CarWire[];
  x: number; y: number; vx: number; vy: number; a: number; flags: number; hp: number; maxHp: number; charge: number;
}
/** `prog`: the lap around the scraps, -1..1, the sign is the direction (as `lapNow`). `from`: the bearing from the scraps where that lap began. */
export interface CloudView { id: string; x: number; y: number; fade: number; prog: number; from: number }

const STEP = 1 / 120;
/** The real walls, a little way out on the desktop. */
export const HARD: Bounds = { l: -ARENA.out, t: -ARENA.out, r: ARENA.w + ARENA.out, b: ARENA.h + ARENA.out };
const IDLE: CarInput = { steer: 0, drift: false, ability: false };

/** One player's view of the game. Owns its car completely; everything shared comes from the host. */
export class Client {
  roster: PlayerInfo[] = [];
  phase: RunPhase = 'lobby';
  tier = 1;
  boss: BossState | null = null;
  bossHp = 0;
  phaseIdx = 0;
  frame = new Frame();
  /** Hazards of a moment between two frames (see update). */
  private between = new Frame();
  remotes = new Map<string, Remote>();
  clouds: CloudView[] = [];
  /** The safe area: the window, or less while an attack shrinks it. Leaving it costs HP. */
  bounds: Bounds = { l: 0, t: 0, r: ARENA.w, b: ARENA.h };
  outside = false;
  running: (Running & { name: string })[] = [];

  car: Car = newCar(ARENA.w / 2 - 120, ARENA.h / 2, 0);
  state: PState = 'alive';
  stats: CarStats = baseStats(PLAYER.maxHp, PLAYER.iframes);
  hp = PLAYER.maxHp;
  invuln = 0;
  ability: AbilityId | null = null;
  abilityCd = 0;
  /** The whole recharge that `abilityCd` counts down from. */
  private abilityFull = 1;
  abilityOn = 0;
  distance = 0;
  hits = 0;
  /** Full laps around the boss in this run; every one is bonus damage (LAP). */
  laps = 0;
  /** Per boss body: the angle driven around it so far, how far it went each way since the last lap, and the last bearing. */
  private orbit: { at: number; lo: number; hi: number; last: number | null }[] = [];
  private shovedAt = 0;
  /** Where the car was, for Ctrl+Z: one entry a frame, as far back as it can go. */
  private past: { t: number; x: number; y: number; vx: number; vy: number; a: number; ux: number; uy: number; hp: number }[] = [];
  /** The last moment HP went down, for a regeneration. */
  private hurtAt = 0;
  taken: string[] = [];
  /** Everybody's upgrades as the host last sent them (the own list is `taken`, which is ahead during a pick). */
  takenBy: Record<string, string[]> = {};
  /** While true the car drives itself in a circle (upgrade screen). */
  autopilot = false;
  /** Tests only: no damage. */
  god = false;
  /** Attack lab: damage is counted, but HP refills instead of running out. */
  immortal = false;
  /** Attack lab: how many times HP ran out and was refilled. */
  spared = 0;
  /** Who hit us, by attack id (balance statistics). */
  onDamage: ((src: number, amount: number) => void) | null = null;
  /** HP losses not yet sent to the host (balance statistics), sent once a second. */
  private dmgLog: DmgWire[] = [];
  private dmgAt = 0;

  private paths: BossPath[] = [];
  private ents = new Map<number, EntView>();
  private acc = 0;
  private sendAt = 0;
  private prevAbility = false;
  private push = { x: 0, y: 0 };
  private bumpedAt = new Map<string, number>();
  private ctx: SampleCtx;
  now = 0;

  constructor(public selfId: string, private send: (m: Msg, to: 'host' | 'all' | string) => void, private on: (e: GameEvent) => void) {
    this.ctx = {
      boss: (i, t) => this.bossAt(i, t), bodies: () => this.paths.length,
      player: (id) => (id === this.selfId ? (this.state === 'alive' ? this.car : null) : this.remotes.get(id)?.state === 'alive' ? this.remotes.get(id)! : null),
    };
  }

  get self() { return this.roster.find((p) => p.id === this.selfId); }
  bossAt(i: number, t: number): Vec { return this.paths[Math.min(i, this.paths.length - 1)]?.at(t) ?? { x: ARENA.w / 2, y: ARENA.h / 2 }; }
  get bodies() { return this.paths.length; }

  // ------------------------------------------------------------ messages
  receive(from: string, m: Msg) {
    switch (m.m) {
      case 'roster': {
        this.roster = m.players;
        const ids = new Set(m.players.map((p) => p.id));
        for (const id of this.remotes.keys()) if (!ids.has(id)) this.remotes.delete(id);
        for (const id of ids) if (id !== this.selfId && !this.remotes.has(id)) this.remotes.set(id, { id, state: 'alive', buf: [], x: -99, y: -99, vx: 0, vy: 0, a: 0, flags: 0, hp: 100, maxHp: 100, charge: 0 });
        this.on({ e: 'roster' });
        break;
      }
      case 'run': this.onRun(m); break;
      case 'phase': this.phaseIdx = m.i; this.on({ e: 'phase', i: m.i, name: m.name }); break;
      case 'atk': {
        if (this.running.some((r) => r.e.id === m.e.id)) break;
        // Own copy: the host keeps mutating its event object in the same process.
        const e = structuredClone(m.e);
        const inst = instantiate(e, this.ctx);
        this.running.push({ e, inst, fresh: true, name: m.name });
        const b = this.bossAt(e.bi, e.t);
        this.on({ e: 'attack', mod: e.mod, name: m.name, x: b.x, y: b.y });
        break;
      }
      case 'patch': { const r = this.running.find((q) => q.e.id === m.id); if (r) r.e.d.k[m.k] = m.v; break; }
      case 'seg':
        if (!this.paths[m.bi]) this.paths[m.bi] = new BossPath();
        this.paths[m.bi].replace(m.from, m.s.slice());
        break;
      case 'clr':
        if (this.running.some((r) => !m.keep.includes(r.e.id))) this.on({ e: 'clear', by: m.by });
        this.running = this.running.filter((r) => m.keep.includes(r.e.id));
        for (const [id, v] of this.ents) if (!m.keep.includes(v.src)) this.ents.delete(id);
        break;
      case 'state': this.onState(m.id, m.s, m.x, m.y, m.by); break;
      case 'picked': this.on({ e: 'picked', n: m.n, of: m.of }); break;
      case 'deny': this.on({ e: 'deny', why: m.why }); break;
      case 'car': this.onCar(m.c); break;
      case 'bump': {
        // The other side saw the contact. Apply it unless this machine has already resolved the same one.
        if (this.state !== 'alive' || this.now - (this.bumpedAt.get(from) ?? -9) < 0.25) break;
        this.bumpedAt.set(from, this.now);
        this.car.vx += clamp(m.x, -260, 260);
        this.car.vy += clamp(m.y, -260, 260);
        this.on({ e: 'bump', x: this.car.x, y: this.car.y, power: hypot(m.x, m.y) });
        break;
      }
      case 'heal': {
        const def = ABILITIES.restore;
        this.on({ e: 'pulse', id: from, x: m.x, y: m.y, r: def.reach! });
        if (this.state === 'alive' && hypot(this.car.x - m.x, this.car.y - m.y) <= def.reach!) this.hp = Math.min(this.stats.maxHp, this.hp + m.hp);
        break;
      }
      case 'snap':
        this.bossHp = m.hp;
        this.clouds = m.cl.map(([id, x, y, fade, prog, from]) => ({ id, x, y, fade, prog, from: from ?? -Math.PI / 2 }));
        receiveEnts(this.ents, m.t, m.en);
        for (const c of m.cars) this.onCar(c); // relay for peers that cannot reach each other directly
        break;
    }
  }

  private onRun(m: Extract<Msg, { m: 'run' }>) {
    const prev = this.phase;
    this.phase = m.phase;
    this.tier = m.tier;
    this.boss = m.boss ?? null;
    this.takenBy = m.taken ?? {};
    if (m.tier === 0) { this.resetRun(); return; }
    if (m.phase === 'intro' && prev !== 'intro') { this.paths = []; this.orbit = []; this.phaseIdx = 0; this.hp = this.stats.maxHp; this.invuln = 1; }
    if (m.phase === 'intro' && m.boss) this.bossHp = m.boss.hpMax;
    if (prev === m.phase && m.phase === 'fight') return;
    this.on({ e: 'run', phase: m.phase, tier: m.tier, boss: m.boss, sum: m.sum, offers: m.offers?.[this.selfId], until: m.time ?? 0, time: m.time ?? 0 });
  }

  private resetRun() {
    this.taken = [];
    this.recalc();
    this.ability = null;
    this.abilityCd = this.abilityOn = 0;
    this.hp = this.stats.maxHp;
    this.distance = this.hits = this.laps = 0;
    const i = Math.max(0, this.roster.findIndex((p) => p.id === this.selfId));
    const a = (i / Math.max(1, this.roster.length)) * TAU + Math.PI * 0.8;
    this.car = newCar(ARENA.w / 2 + Math.cos(a) * 130, ARENA.h / 2 + Math.sin(a) * 80, a + Math.PI / 2);
    this.past.length = 0;
    this.state = 'alive';
    for (const r of this.remotes.values()) r.state = 'alive';
  }

  private onState(id: string, s: PState, x: number, y: number, by?: string) {
    // Back or deleted for good: the scraps are gone now, not when the next snapshot says so.
    if (s !== 'dead') this.clouds = this.clouds.filter((q) => q.id !== id);
    if (id === this.selfId) {
      if (s === 'alive' && this.state !== 'alive') {
        this.car = newCar(x, y, Math.atan2(ARENA.h / 2 - y, ARENA.w / 2 - x));
        this.hp = by ? Math.round(this.stats.maxHp * PLAYER.reviveHp) : this.stats.maxHp;
        this.invuln = PLAYER.reviveIframes;
        for (const o of this.orbit) o.last = null; // it did not drive here
        this.past.length = 0;
      }
      this.state = s;
    } else {
      const r = this.remotes.get(id);
      if (r) { r.state = s; if (s === 'alive') r.buf.length = 0; }
    }
    this.on({ e: s, id, x, y, by });
  }

  private onCar(c: CarWire) {
    if (c[0] === this.selfId) return;
    const r = this.remotes.get(c[0]);
    if (!r || (r.buf.length && r.buf[r.buf.length - 1][1] >= c[1])) return;
    const last = r.buf[r.buf.length - 1];
    if (last && c[8] < last[8] - 8 && r.state === 'alive') this.on({ e: 'remoteHit', id: r.id, x: c[2], y: c[3] });
    if (last && c[7] & FLAG.boost && !(last[7] & FLAG.boost)) this.on({ e: 'boost', id: r.id, x: c[2], y: c[3], power: 0.6 });
    if (last && c[14] > last[14]) this.on({ e: 'lap', id: r.id, body: this.nearest(c[2], c[3]) });
    r.buf.push(c);
    if (r.buf.length > 16) r.buf.shift();
  }

  // ------------------------------------------------------------ upgrades
  pick(i: number, offers: string[]) {
    const u = UPGRADES.find((q) => q.id === offers[i]);
    if (!u) return;
    this.taken.push(u.id);
    const before = this.stats.maxHp;
    this.recalc();
    this.hp += this.stats.maxHp - before;
    if (u.ability) { this.ability = u.ability; this.abilityCd = 0; }
    this.send({ m: 'pick', i }, 'host');
  }
  /** Lab: this exact list of upgrades, at once. The ability is the last one in it; HP keeps its share. */
  setBuild(taken: string[]) {
    const share = this.hp / this.stats.maxHp;
    this.taken = [...taken];
    this.recalc();
    this.hp = Math.max(1, Math.round(this.stats.maxHp * share));
    const ab = taken.map((id) => upgradeDef(id)?.ability).filter(Boolean).at(-1) ?? null;
    if (ab !== this.ability) { this.ability = ab; this.abilityCd = this.abilityOn = 0; }
  }
  /** Lab: the ability is ready again. */
  rechargeAbility() { this.abilityCd = 0; }
  private recalc() { this.stats = buildStats(this.taken); }

  // ------------------------------------------------------------ frame
  update(now: number, dt: number, input: CarInput) {
    this.now = now;
    dt = clamp(dt, 0, 0.25);
    this.running = this.running.filter((r) => now - r.e.t <= r.inst.dur);
    sampleAll(this.running, now, this.frame);
    for (const v of this.ents.values()) emitEnt(v, now - NET.interp, this.frame);
    const i = this.frame.inset;
    this.bounds = { l: i[0], t: i[1], r: ARENA.w - i[2], b: ARENA.h - i[3] };
    const b = this.bounds, c = this.car;
    this.outside = this.state === 'alive' && (c.x < b.l - 1 || c.x > b.r + 1 || c.y < b.t - 1 || c.y > b.b + 1);
    this.remoteCars(now);
    this.strikes(dt);

    if (this.state === 'alive') {
      this.drive(dt, this.autopilot ? this.circle() : input);
      this.remember(now);
      if (this.stats.regen && this.phase === 'fight' && now - this.hurtAt >= PLAYER.regenDelay) this.hp = Math.min(this.stats.maxHp, this.hp + this.stats.regen * dt);
      if (this.phase === 'fight') {
        this.lap();
        // A strike lasts STRIKE.live: on a slow frame it could fall between two looks, so the moments in between are looked at too.
        for (let t = now - dt + STRIKE.live * 0.6; t < now - 0.005 && this.state === 'alive'; t += STRIKE.live * 0.6) { sampleAll(this.running, t, this.between); this.damage(0, this.between.haz, true); }
        if (this.state === 'alive') this.damage(dt);
      }
    }
    this.prevAbility = input.ability;

    if (now >= this.sendAt) {
      this.sendAt = now + 1 / NET.carHz;
      const c = this.car, r = (v: number) => Math.round(v * 10) / 10;
      const flags = (c.drifting ? FLAG.drift : 0) | (this.invuln > 0 ? FLAG.inv : 0) | (this.abilityOn > 0 && this.ability === 'shield' ? FLAG.shield : 0) |
        (this.abilityOn > 0 && this.ability === 'phase' ? FLAG.phase : 0) | (c.boost > 25 ? FLAG.boost : 0);
      this.send({ m: 'car', c: [this.selfId, Math.round(now * 1000) / 1000, r(c.x), r(c.y), r(c.vx), r(c.vy), Math.round(c.a * 100) / 100, flags, Math.ceil(this.hp), this.stats.maxHp,
        Math.round(c.charge * 100) / 100, Math.round(this.distance), this.hits, 1, this.laps] }, 'all');
    }
    this.flushDmg(now);
  }

  private drive(dt: number, input: CarInput) {
    this.invuln = Math.max(0, this.invuln - dt);
    this.abilityCd = Math.max(0, this.abilityCd - dt);
    this.abilityOn = Math.max(0, this.abilityOn - dt);
    if (input.ability && !this.prevAbility) this.useAbility();

    const c = this.car;
    const ghost = this.abilityOn > 0 && this.ability === 'phase';
    const ev = { boosted: 0, wall: 0 };
    const solid = !ghost && (this.phase === 'fight' || this.phase === 'intro');
    let deep = 0, body = 0;
    this.acc = Math.min(this.acc + dt, 0.25);
    const aim = input.aim, step = { ...input };
    while (this.acc >= STEP) {
      this.acc -= STEP;
      // A stick shows where to go: the wheel turns towards it, the less the closer the nose is.
      if (aim !== undefined) step.steer = clamp(wrapAngle(aim - c.a) * PAD.aimGain, -1, 1);
      this.frame.pushAt(c.x, c.y, this.push);
      this.distance += stepCar(c, step, this.stats, STEP, HARD, ghost ? [] : this.frame.solids, this.push, ev);
      if (solid) for (let i = 0; i < this.paths.length; i++) { const k = repel(c, this.bossAt(i, this.now), STEP); if (k > deep) { deep = k; body = i; } }
    }
    if (ev.boosted > 0) this.on({ e: 'boost', id: this.selfId, x: c.x, y: c.y, power: ev.boosted });
    if (ev.wall > 55) this.on({ e: 'wall', x: c.x, y: c.y, power: ev.wall });
    if (deep > 0.1 && this.now > this.shovedAt) { this.shovedAt = this.now + 0.4; this.on({ e: 'shove', body, power: deep }); }
    if (ghost) return;

    for (const r of this.remotes.values()) {
      if (r.state !== 'alive' || !r.buf.length || r.flags & FLAG.phase) continue;
      const other = bumpCars(c, r);
      if (!other) continue;
      const power = hypot(other.x, other.y);
      if (power > 12 && this.now - (this.bumpedAt.get(r.id) ?? -9) > 0.2) {
        this.bumpedAt.set(r.id, this.now);
        this.send({ m: 'bump', x: Math.round(other.x), y: Math.round(other.y) }, r.id);
        this.on({ e: 'bump', x: (c.x + r.x) / 2, y: (c.y + r.y) / 2, power });
      }
    }
  }

  private nearest(x: number, y: number) {
    let best = 0, min = Infinity;
    for (let i = 0; i < this.paths.length; i++) { const b = this.bossAt(i, this.now), d = hypot(x - b.x, y - b.y); if (d < min) { min = d; best = i; } }
    return best;
  }
  /** The furthest current lap: which boss body, and how much of it is done, -1..1 (the sign is the direction). */
  get lapNow() {
    let body = 0, p = 0;
    this.orbit.forEach((o, i) => { const f = o.at - o.lo, b = o.hi - o.at, q = f >= b ? f / TAU : -b / TAU; if (Math.abs(q) > Math.abs(p)) { p = q; body = i; } });
    return { body, p };
  }
  /**
   * Laps are counted here, like the distance: both machines would need the same car and boss at the same moment otherwise.
   * A lap is a full turn from the furthest point the other way, so half a circle driven backwards before it takes nothing away.
   */
  private lap() {
    for (let i = 0; i < this.paths.length; i++) {
      const o = (this.orbit[i] ??= { at: 0, lo: 0, hi: 0, last: null }), b = this.bossAt(i, this.now), dx = this.car.x - b.x, dy = this.car.y - b.y;
      if (hypot(dx, dy) < LAP.core) { o.last = null; continue; }
      const a = Math.atan2(dy, dx);
      if (o.last !== null) o.at += wrapAngle(a - o.last);
      o.last = a;
      o.lo = Math.min(o.lo, o.at); o.hi = Math.max(o.hi, o.at);
      if (o.at - o.lo >= TAU) { o.lo += TAU; o.hi = o.at; } else if (o.hi - o.at >= TAU) { o.hi -= TAU; o.lo = o.at; } else continue;
      this.laps++;
      this.on({ e: 'lap', id: this.selfId, body: i });
    }
  }

  /** Autopilot: lazy circles around the centre. */
  private circle(): CarInput {
    const c = this.car, dx = ARENA.w / 2 - c.x, dy = ARENA.h / 2 - c.y;
    const off = wrapAngle(Math.atan2(dy, dx) - c.a);
    return { steer: hypot(dx, dy) > 85 ? clamp(off * 2, -1, 1) : 0.45, drift: false, ability: false };
  }

  /** Ctrl+Z: where the car was, kept as far back as it can go and not further. */
  private remember(now: number) {
    if (this.ability !== 'rewind') { this.past.length = 0; return; }
    const c = this.car, back = ABILITIES.rewind.back! + 0.2;
    this.past.push({ t: now, x: c.x, y: c.y, vx: c.vx, vy: c.vy, a: c.a, ux: c.ux, uy: c.uy, hp: this.hp });
    while (this.past.length && this.past[0].t < now - back) this.past.shift();
  }

  /** 0..1, 1 = the ability can be used. */
  get abilityReady() { return 1 - this.abilityCd / this.abilityFull; }
  private useAbility() {
    if (!this.ability || this.abilityCd > 0) return;
    if (this.ability === 'wipe' && this.phase !== 'fight') return; // nothing to wipe: do not waste it
    const def = ABILITIES[this.ability], c = this.car;
    this.abilityCd = this.abilityFull = (def.cooldown + (def.perMate ?? 0) * Math.max(0, this.roster.length - 1)) * this.stats.abilityCd;
    this.abilityOn = def.duration;
    if (def.dash) {
      // Along the heading, like a small drift boost that does not need a drift.
      c.boost = Math.max(c.boost, def.dash);
      c.vx += Math.cos(c.a) * def.dash; c.vy += Math.sin(c.a) * def.dash;
    }
    if (this.ability === 'wipe') { this.invuln = Math.max(this.invuln, def.duration); this.send({ m: 'wipe' }, 'host'); }
    if (this.ability === 'rewind') {
      // The oldest place within `back` seconds: right after a revive there is less to go back to.
      const p = this.past.find((q) => q.t >= this.now - def.back!) ?? this.past[0];
      if (p) {
        this.on({ e: 'pulse', id: this.selfId, x: c.x, y: c.y, r: 14 });
        Object.assign(c, { x: p.x, y: p.y, vx: p.vx, vy: p.vy, a: p.a, ux: p.ux, uy: p.uy, boost: 0, charge: 0, drifting: false });
        this.hp = Math.max(this.hp, p.hp);
        this.past.length = 0;
        for (const o of this.orbit) o.last = null; // it did not drive back round the boss
        this.on({ e: 'pulse', id: this.selfId, x: c.x, y: c.y, r: 20 });
      }
      this.invuln = Math.max(this.invuln, def.duration);
    }
    if (this.ability === 'brake') {
      // Only the momentum: the car speeds up again at once, as after any slowdown.
      c.boost = 0; c.ux = c.uy = 0;
      const k = Math.min(1, (CAR.speed * this.stats.speed * def.slow!) / Math.max(1, hypot(c.vx, c.vy)));
      c.vx *= k; c.vy *= k;
    }
    if (this.ability === 'restore') {
      this.hp = Math.min(this.stats.maxHp, this.hp + def.heal!);
      this.on({ e: 'pulse', id: this.selfId, x: c.x, y: c.y, r: def.reach! });
      this.send({ m: 'heal', x: Math.round(c.x), y: Math.round(c.y), hp: def.heal! }, 'all');
    }
    this.on({ e: 'ability', id: this.ability });
  }

  /** between: a look at a moment between two frames. Only hits count there, lingering zones are paid for once a frame. */
  private damage(dt: number, haz = this.frame.haz, between = false) {
    if (this.god) return;
    const c = this.car, r = CAR.hitRadius * this.stats.hitbox;
    if (this.abilityOn > 0 && this.ability === 'phase') return;
    const shield = this.abilityOn > 0 && this.ability === 'shield';
    let drain = 0, drainSrc = 0;
    if (this.outside && !between) { drain = PLAYER.outside; drainSrc = OUTSIDE; }
    for (const h of haz) {
      if (h.s !== Live || hazDist(h, c.x, c.y) > r) continue;
      if (h.drain) { const rate = h.rate ?? PLAYER.drain; if (!between && rate > drain) { drain = rate; drainSrc = h.src; } continue; }
      if (this.invuln > 0) continue;
      if (shield) { this.abilityOn = 0; this.invuln = this.stats.iframes; this.logDmg(h.src, h.dmg, 2); this.on({ e: 'hit', x: c.x, y: c.y, shield: true }); continue; }
      this.hp -= h.dmg;
      this.hurtAt = this.now;
      this.hits++;
      this.invuln = this.stats.iframes;
      this.onDamage?.(h.src, h.dmg);
      this.logDmg(h.src, h.dmg, 0);
      this.on({ e: 'hit', x: c.x, y: c.y, shield: false });
      if (this.hp <= 0) { this.die(h.src); return; }
    }
    if (drain && !shield && this.invuln <= 0) {
      this.hp -= drain * dt;
      this.hurtAt = this.now;
      this.onDamage?.(drainSrc, drain * dt);
      this.logDmg(drainSrc, drain * dt, 1);
      this.on({ e: 'drain' });
      if (this.hp <= 0) this.die(drainSrc);
    }
  }

  /** kind: 0 hit, 1 drain (summed per second and source), 2 a hit the shield took. */
  private logDmg(src: number, amount: number, kind: number) {
    const t = Math.round(this.now * 100) / 100;
    if (kind === 1) {
      const last = this.dmgLog.findLast((w) => w[3] === 1 && w[1] === src);
      if (last && Math.floor(last[0]) === Math.floor(t)) { last[2] += amount; return; }
    }
    if (this.dmgLog.length < 300) this.dmgLog.push([t, src, amount, kind]);
  }
  private flushDmg(now: number) {
    if (now < this.dmgAt || !this.dmgLog.length) return;
    this.dmgAt = now + 1;
    this.send({ m: 'dmg', d: this.dmgLog.map((w) => [w[0], w[1], Math.round(w[2] * 100) / 100, w[3]]) }, 'host');
    this.dmgLog = [];
  }

  private die(by: number) {
    if (this.immortal) { this.spared++; this.hp = this.stats.maxHp; this.invuln = Math.max(this.invuln, 1); return; }
    this.hp = 0;
    this.state = 'dead';
    this.send({ m: 'died', x: this.car.x, y: this.car.y, by }, 'host');
  }

  /** Detect the moment when attacks go live, for flashes, shake and sound. */
  private strikes(dt: number) {
    const seen = new Set<number>();
    for (const h of this.frame.haz) {
      if (h.s !== Live || h.p >= dt || h.p < 0 || seen.has(h.src)) continue;
      seen.add(h.src);
      const big = h.k !== 'circle' || h.r > 20;
      const x = h.k === 'beam' ? clamp((h.x + h.x2) / 2, 0, ARENA.w) : h.x, y = h.k === 'beam' ? clamp((h.y + h.y2) / 2, 0, ARENA.h) : h.y;
      this.on({ e: 'strike', x, y, big, mod: this.running.find((r) => r.e.id === h.src)?.e.mod ?? '' });
    }
  }

  private remoteCars(now: number) {
    const t = now - NET.interp;
    for (const r of this.remotes.values()) {
      const b = r.buf;
      if (!b.length) continue;
      let i = b.length - 1;
      while (i > 0 && b[i][1] > t) i--;
      const p = b[i], q = b[Math.min(i + 1, b.length - 1)];
      if (p === q) {
        const ext = clamp(t - p[1], 0, 0.15);
        r.x = p[2] + p[4] * ext; r.y = p[3] + p[5] * ext; r.vx = p[4]; r.vy = p[5]; r.a = p[6];
      } else {
        const u = clamp((t - p[1]) / (q[1] - p[1]), 0, 1);
        r.x = lerp(p[2], q[2], u); r.y = lerp(p[3], q[3], u); r.vx = lerp(p[4], q[4], u); r.vy = lerp(p[5], q[5], u); r.a = lerpAngle(p[6], q[6], u);
      }
      const l = b[b.length - 1];
      r.flags = l[7]; r.hp = l[8]; r.maxHp = l[9]; r.charge = l[10];
    }
  }
}
export { IDLE };
