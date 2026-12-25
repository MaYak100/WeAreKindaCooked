import { ARENA, BOSS, CLOUD, DIFFICULTY, LAP, NET, PLAYER, bossSpawn, type Size, type Window } from '../config/game';
import { BOSSES, BOSS_IDS, type Unique } from '../config/bosses';
import { BOSS_TEXT } from '../config/bossText';
import { PLAYER_COLORS } from '../config/palette';
import { eyesOf, skinOf, type Look } from '../config/skins';
import { UPGRADES } from '../config/upgrades';
import { BUILD } from '../config/net';
import { CODE, instantiate, type Atk, type EntDef, type EntType, type HostApi, type Running, type SampleCtx, type Target } from '../attacks';
import { clamp, hypot, wrapAngle, TAU } from '../core/math';
import { Rng } from '../core/rng';
import type { BossId, PlayerInfo, RunPhase, RunSummary, Vec } from '../core/types';
import type { BossState, CarWire, Msg, NetPath, PState, SegWire } from '../net/messages';
import { FightRecorder, type FightRecord } from './record';
import { OUTSIDE } from './client';
import { BossPath } from './bossPath';
import { Director } from './director';
import { packEnt, stepEnt, type Ent } from './ents';

interface HPlayer {
  info: PlayerInfo;
  state: PState;
  car: CarWire | null;
  /** Distance already counted. */ counted: number;
  /** Laps already counted. */ laps: number;
  stats: Stats;
  /** Last HP this player reported, to add up what they lose. */ hpSeen: number;
  picked: boolean;
  taken: string[];
  /** Typical round trip to this player, seconds, as they report it. */ rtt: number;
  /** Bot, god mode or a forced boss/tier: not a real player for the statistics. */ test: boolean;
  /** How they reached the host and how long it took, ms. */ net?: [NetPath, number];
}
const NET_PATHS: NetPath[] = ['direct', 'relay', 'local', 'unknown'];
/** `damage`: boss HP this player took away. `hurt`: HP they lost. */
interface Stats { distance: number; laps: number; hits: number; deaths: number; revives: number; killer: string; damage: number; hurt: number }
const newStats = (): Stats => ({ distance: 0, laps: 0, hits: 0, deaths: 0, revives: 0, killer: '', damage: 0, hurt: 0 });
/**
 * `by`: per rescuer inside the area, the bearing they came in at, the angle driven around the scraps since, how far it went each way,
 * and the last bearing (as `Client.orbit`). `prog`: the best lap, -1..1, the sign is the direction; `from`: the bearing where it began.
 */
interface Cloud { x: number; y: number; fade: number; by: Map<string, { from: number; at: number; lo: number; hi: number; last: number | null }>; prog: number; from: number }

/** Shared state authority. Runs next to the host's own client and talks to everybody (itself included) through messages. */
export class Host {
  players = new Map<string, HPlayer>();
  phase: RunPhase = 'lobby';
  tier = 1;
  boss: BossState | null = null;
  hp = 0;
  phaseIdx = 0;
  /** For tests and balance runs: force the first boss / start tier. */
  forceBoss: BossId | null = null;

  private rng: Rng;
  private bag: BossId[] = [];
  private now = 0;
  private phaseEnd = 0;
  private fightStart = 0;
  private runStart = 0;
  private nextSnap = 0;
  private atkId = 1;
  private entId = 1;
  private running: (Running & { name: string })[] = [];
  private names = new Map<number, string>();
  private ents: Ent[] = [];
  private clouds = new Map<string, Cloud>();
  private paths: BossPath[] = [];
  private holdUntil = [0, 0];
  private director: Director | null = null;
  private defeated: { id: BossId; name: string }[] = [];
  private wipeAt = 0;
  private summary: RunSummary | undefined;
  private offers: Record<string, string[]> | undefined;
  private lastKiller = '';
  private lastKillerId: BossId | undefined;

  /** Balance statistics: one record per boss fight (src/sim/record.ts). Nothing is recorded while this is null. */
  onRecord: ((r: FightRecord) => void) | null = null;
  recordMode = 'solo';
  private record: FightRecorder | null = null;
  private runId = '';
  private fightNo = 0;
  private killAt = 0;

  constructor(private emit: (m: Msg, to?: string) => void, seed = (Math.random() * 2 ** 32) >>> 0) { this.rng = new Rng(seed); }

  // ------------------------------------------------------------ players
  addPlayer(id: string, name: string, look: Partial<Look>, host = false, test = false) {
    if (this.players.has(id)) { this.setProfile(id, name, look); return; }
    if (this.players.size >= PLAYER.maxPlayers) { this.emit({ m: 'deny', why: 'full' }, id); return; }
    const running = this.phase !== 'lobby' && this.phase !== 'over';
    const info = { id, name: name.slice(0, 14) || 'virus', color: this.freeColor(look.color), skin: skinOf(look.skin), eyes: eyesOf(look.eyes), host };
    this.players.set(id, { info, state: running ? 'out' : 'alive', car: null, counted: 0, laps: 0, stats: newStats(), hpSeen: 0, picked: false, taken: [], rtt: 0, test });
    this.sendRoster();
    // Somebody joined in the middle of a run: show them the fight; they get a car after this boss.
    this.emit(this.runMsg(), id);
    if (running) {
      this.paths.forEach((p, bi) => this.emit({ m: 'seg', bi, from: 0, s: p.segs }, id));
      for (const r of this.running) this.emit({ m: 'atk', e: r.e, name: r.name }, id);
      this.emit({ m: 'state', id, s: 'out', x: 0, y: 0 });
    }
  }
  setProfile(id: string, name: string, look: Partial<Look>) {
    const p = this.players.get(id);
    if (!p || this.phase !== 'lobby') return;
    p.info.name = name.slice(0, 14) || 'virus';
    p.info.skin = skinOf(look.skin ?? p.info.skin);
    p.info.eyes = eyesOf(look.eyes ?? p.info.eyes);
    if (look.color !== undefined && ![...this.players.values()].some((q) => q !== p && q.info.color === look.color)) p.info.color = this.freeColor(look.color, id); // somebody else's: keep your own
    this.sendRoster();
  }
  removePlayer(id: string) {
    const n = this.players.size;
    if (!this.players.delete(id)) return;
    this.clouds.delete(id);
    if (this.boss && this.phase === 'fight' && n > 1) {
      // Keep HP per player constant.
      const k = (n - 1) / n;
      this.hp *= k; this.boss.hpMax *= k;
      this.emit(this.runMsg());
    }
    this.sendRoster();
  }
  /** Everybody has their own colour. A taken one is replaced by one of the four everybody owns: they are the first in the list, and four is a full room. */
  private freeColor(want: number | undefined, self?: string) {
    const used = new Set([...this.players.values()].filter((p) => p.info.id !== self).map((p) => p.info.color));
    const c = clamp(Math.round(want ?? 0) || 0, 0, PLAYER_COLORS.length - 1);
    if (!used.has(c)) return c;
    let free = c % 4;
    while (used.has(free)) free = (free + 1) % PLAYER_COLORS.length;
    return free;
  }
  private sendRoster() { this.emit({ m: 'roster', players: [...this.players.values()].map((p) => p.info) }); }
  private runMsg(): Msg {
    return { m: 'run', phase: this.phase, t: this.now, tier: this.tier, boss: this.boss ?? undefined, sum: this.summary, offers: this.offers, time: this.phaseEnd, taken: this.takenAll() };
  }
  /** Everybody's upgrades, so every HUD can show every build. Only those who took something. */
  private takenAll(): Record<string, string[]> | undefined {
    const o: Record<string, string[]> = {};
    for (const p of this.players.values()) if (p.taken.length) o[p.info.id] = p.taken;
    return Object.keys(o).length ? o : undefined;
  }

  // ------------------------------------------------------------ run flow
  start(now: number) {
    if (this.phase !== 'lobby' && this.phase !== 'over') return;
    this.now = now;
    this.tier = this.tier0;
    this.bag = [];
    this.defeated = [];
    this.summary = undefined;
    this.runStart = now;
    this.runId = Math.random().toString(36).slice(2, 10);
    this.fightNo = 0;
    this.lastKiller = ''; this.lastKillerId = undefined;
    for (const p of this.players.values()) { p.stats = newStats(); p.hpSeen = 0; p.taken = []; p.state = 'alive'; }
    this.emit({ m: 'run', phase: 'lobby', t: now, tier: 0 }); // resets every client's upgrades
    this.intro();
  }
  tier0 = 1;

  /**
   * Attack lab (solo). Alone: one move of one boss in a loop, the boss cannot be hurt.
   * `fight`: a real fight of this tier from `phase` on, against a boss that always keeps this move in this size on the screen.
   * `fight` without a move: the fight as it is in the game, the director is left alone. A dead boss starts again in both.
   */
  lab: { id: BossId; move: Unique | null; intensity: number; at: number; cut: number; fight: boolean; size: Size } | null = null;
  /** Lab: how many times the boss of the fight was deleted, and the seconds the last time took. */
  labKills = { n: 0, time: 0 };
  labPlay(o: { id: BossId; move: Unique | null; size: Size; intensity: number; fight: boolean; phase?: number }, now: number) {
    this.now = now;
    const { id, phase = 0 } = o, bodies = BOSSES[id].bodies ?? 1, again = this.boss?.id === id && this.phase === 'fight' && !o.fight && !this.lab?.fight;
    this.clearAll([]);
    this.lab = { ...o, at: now + 1, cut: Infinity };
    this.phaseIdx = phase;
    if (!again) {
      const scale = Math.min(BOSS.hpMaxScale, 1 + (this.tier - 1) * BOSS.hpPerTier);
      this.boss = { id, tier: this.tier, hpMax: BOSS.hp * scale, bodies, startedAt: now };
      this.hp = this.boss.hpMax * (1 - phase / 3);
      this.phase = 'intro';
      this.paths = Array.from({ length: bodies }, () => new BossPath());
      this.holdUntil = [now + 0.6, now + 0.6];
      this.reviveAll();
      this.emit(this.runMsg());
      for (let i = 0; i < bodies; i++) { const x = ARENA.w / 2 + (bodies > 1 ? (i ? 60 : -60) : 0), y = ARENA.h / 2; this.pushSegs(i, 0, [[now - 1, 0, x, y, x, y, 0]]); }
      this.phase = 'fight';
      this.emit(this.runMsg());
    }
    this.director = new Director(id, this.tier, bodies);
    let call = '';
    if (o.fight) { if (o.move) this.director.rehearse(o.move, o.size); call = this.director.setPhase(phase, now, 0.8, this.rng); }
    if (!again && phase) this.emit({ m: 'phase', i: phase, name: call });
  }
  /** What the lab shows: the knobs of the rated attack, the budget, and everything that runs. */
  labInfo() {
    const d = this.director, own = (id: number) => !!d?.focusIds.has(id);
    return { p: this.running.find((r) => own(r.e.id))?.e.p ?? null, own, budget: d?.budget ?? 0, layers: d?.layers ?? [], tails: d?.tails(this.now) ?? [], seen: d?.seen(this.now) ?? 0, freed: d?.freed ?? 0 };
  }
  /** Lab: try another release time on the attack that is running right now. */
  labFree(sec: number) { if (this.director) this.director.focusFree = sec; }
  /** Lab: turn the window dial, also for what is running right now. */
  labWindow(w: Window) { if (this.director) this.director.window = { ...w }; }

  toLobby() {
    this.endRecord('left', this.now);
    this.phase = 'lobby';
    this.boss = null;
    this.clearAll([]);
    this.emit(this.runMsg());
  }

  private intro() {
    if (!this.bag.length) {
      this.bag = this.rng.shuffle([...BOSS_IDS]);
      // No immediate repeat across a reshuffle.
      if (this.boss && this.bag[this.bag.length - 1] === this.boss.id) this.bag.unshift(this.bag.pop()!);
    }
    const id = this.forceBoss ?? this.bag.pop()!;
    const n = Math.max(1, this.players.size);
    const scale = Math.min(BOSS.hpMaxScale, 1 + (this.tier - 1) * BOSS.hpPerTier);
    const bodies = BOSSES[id].bodies ?? 1;
    this.boss = { id, tier: this.tier, hpMax: BOSS.hp * n * scale, bodies, startedAt: this.now + BOSS.introTime };
    this.hp = this.boss.hpMax;
    this.phaseIdx = 0;
    this.offers = undefined;
    this.clearAll([]);
    this.phase = 'intro';
    this.phaseEnd = this.now + BOSS.introTime;
    this.paths = Array.from({ length: bodies }, () => new BossPath());
    this.holdUntil = [this.now + BOSS.introTime, this.now + BOSS.introTime];
    this.reviveAll();
    this.emit(this.runMsg());
    for (let i = 0; i < bodies; i++) {
      const { x, y } = bossSpawn(i, bodies);
      this.pushSegs(i, 0, [[this.now - 1, 0, x, y, x, y, 0]]);
    }
    this.director = new Director(id, this.tier, bodies);
  }

  private reviveAll() {
    let i = 0;
    for (const p of this.players.values()) {
      if (p.state !== 'alive') {
        const c = this.clouds.get(p.info.id);
        const a = (i / Math.max(1, this.players.size)) * TAU + 0.6;
        p.state = 'alive';
        this.emit({ m: 'state', id: p.info.id, s: 'alive', x: c?.x ?? ARENA.w / 2 + Math.cos(a) * 130, y: c?.y ?? ARENA.h / 2 + Math.sin(a) * 85 });
      }
      i++;
    }
    this.clouds.clear();
  }

  private clearAll(keep: number[], by?: string) {
    this.running = this.running.filter((r) => keep.includes(r.e.id));
    this.ents = this.ents.filter((e) => keep.includes(e.src));
    this.director?.cleared(keep);
    this.record?.cleared(keep, this.now);
    this.emit({ m: 'clr', keep, by });
  }

  // ------------------------------------------------------------ main update
  update(now: number, dt: number) {
    this.now = now;
    dt = Math.min(dt, 0.25);
    if (this.phase === 'intro' && now >= this.phaseEnd) {
      this.phase = 'fight';
      this.fightStart = now;
      this.emit(this.runMsg());
      this.director!.setPhase(0, now, 0.4, this.rng);
      this.beginRecord();
    } else if (this.phase === 'fight') this.fight(dt);
    else if (this.phase === 'outro' && now >= this.phaseEnd) {
      // Sent only now: the last HP losses of the fight are still on their way from the guests.
      this.endRecord('kill', this.killAt);
      this.beginUpgrade();
    }
    else if (this.phase === 'upgrade') {
      const all = [...this.players.values()].every((p) => p.picked);
      if (all && this.phaseEnd > now + 0.9) this.phaseEnd = now + 0.9;
      if (now >= this.phaseEnd) { this.tier++; this.intro(); }
    }
    if (this.phase !== 'lobby' && this.phase !== 'over') this.movement();
    if (now >= this.nextSnap) { this.nextSnap = now + 1 / NET.snapHz; this.snapshot(); }
  }

  private fight(dt: number) {
    const boss = this.boss!, now = this.now;
    const rage = this.rage();
    const dh = { now, rng: this.rng, team: this.targets().length, launch: (e: Omit<Atk, 'id'>, name: string) => this.launch(e, name) };
    const lab = this.lab;
    if (lab && !lab.fight) {
      this.hp = boss.hpMax;
      this.director!.expire(now);
      // Over and over: wait for the end (endless ones are cut after a while), a short breath, again.
      if (!this.running.length && !lab.at) lab.at = now + 0.9;
      if (this.running.length && now > lab.cut) { this.clearAll([]); lab.at = now + 0.6; }
      if (lab.at && now >= lab.at && lab.move) { lab.at = 0; lab.cut = now + 22; this.director!.castOnly(dh, lab.move, lab.intensity, lab.size); }
    } else if (lab && this.hp <= 0) {
      // The boss is dead: the same fight from the beginning.
      const { focusFree, window } = this.director!;
      this.labKills = { n: this.labKills.n + 1, time: now - boss.startedAt };
      this.labPlay({ ...lab, phase: 0 }, now);
      Object.assign(this.director!, { focusFree, window });
      return;
    } else this.director!.update(dh, rage);
    this.record?.sample(now, this.hp);

    const api = this.api();
    this.running = this.running.filter((r) => now - r.e.t <= r.inst.dur);
    for (const r of [...this.running]) CODE[r.e.mod].tick?.(api, r.e, r.e.p, now - r.e.t);

    const world = { targets: this.targets(), clouds: [...this.clouds].map(([id, c]) => ({ id, x: c.x, y: c.y })), eatCloud: (id: string) => this.eraseCloud(id) };
    this.ents = this.ents.filter((e) => stepEnt(e, dt, world));
    this.updateClouds(dt);

    const idx = this.hp <= 0 ? 3 : this.hp <= boss.hpMax / 3 ? 2 : this.hp <= (boss.hpMax * 2) / 3 ? 1 : 0;
    if (idx === 3) {
      this.defeated.push({ id: boss.id, name: BOSS_TEXT[boss.id].name });
      this.killAt = now;
      this.phase = 'outro';
      this.phaseEnd = now + BOSS.outroTime;
      this.hp = 0;
      this.clearAll([]);
      for (let i = 0; i < this.paths.length; i++) this.hold(i, now + 60);
      this.emit({ ...(this.runMsg() as any), time: now - this.fightStart });
      this.reviveAll();
    } else if (idx > this.phaseIdx) {
      // Whatever is on the screen stays: it was aimed along the announced path, so the boss must not stop either. Wiping is an ability now.
      this.phaseIdx = idx;
      this.emit({ m: 'phase', i: idx, name: this.director!.setPhase(idx, now, 1.3, this.rng) });
    }

    const alive = [...this.players.values()].some((p) => p.state === 'alive');
    if (alive) this.wipeAt = 0;
    else if (!this.wipeAt) this.wipeAt = now + 1.6;
    else if (now > this.wipeAt) this.gameOver();
  }

  /** 0 at the start of the current third of HP, 1 at its end. */
  private rage() {
    const third = this.boss!.hpMax / 3;
    return clamp(1 - (this.hp - third * (2 - this.phaseIdx)) / third, 0, 1);
  }

  // ------------------------------------------------------------ statistics
  private beginRecord() {
    this.record = null;
    if (!this.onRecord || this.lab || !this.boss || !this.director) return;
    const head = { build: BUILD, mode: this.recordMode, run: this.runId, fight: ++this.fightNo, boss: this.boss.id, tier: this.tier };
    const alive = () => [...this.players.values()].filter((p) => p.state === 'alive').length;
    this.record = new FightRecorder(head, this.now, () => this.phaseIdx, alive);
    this.director.listener = this.record;
  }
  /** The host is closing the room: whatever is being recorded goes out now. */
  leave() { if (this.phase === 'outro') this.endRecord('kill', this.killAt); else this.endRecord('left', this.now); }
  /** The fight is over (or abandoned): hand its record out. */
  endRecord(result: FightRecord['result'], at: number) {
    const r = this.record;
    if (!r) return;
    this.record = null;
    if (this.director) this.director.listener = null;
    const ps = [...this.players.values()];
    const net = ps.filter((p) => p.net).map((p) => [r.slot(p.info.id), p.net![0], p.net![1]] as [number, NetPath, number]);
    this.onRecord?.(r.finish(result, at, Math.max(0, this.hp), ps.length, ps.filter((p) => p.test).length, net));
  }

  private gameOver() {
    this.endRecord('wipe', this.now);
    this.summary = {
      bosses: this.defeated, tier: this.tier, time: this.now - this.runStart,
      killer: this.lastKiller || BOSS_TEXT[this.boss!.id].name, killerId: this.lastKiller ? this.lastKillerId : this.boss!.id,
      players: [...this.players.values()].map((p) => ({
        id: p.info.id, name: p.info.name, color: p.info.color, skin: p.info.skin, eyes: p.info.eyes, distance: Math.round(p.stats.distance), laps: p.stats.laps, hits: p.stats.hits,
        deaths: p.stats.deaths, revives: p.stats.revives, damage: Math.round(p.stats.damage), hurt: Math.round(p.stats.hurt), taken: [...p.taken],
      })),
    };
    this.phase = 'over';
    this.wipeAt = 0;
    this.clearAll([]);
    this.clouds.clear();
    this.emit(this.runMsg());
  }

  private beginUpgrade() {
    this.offers = {};
    for (const p of this.players.values()) {
      p.picked = false;
      const pool = UPGRADES.filter((u) => {
        const have = p.taken.filter((t) => t === u.id).length;
        if (have >= u.max) return false;
        // Ability-only bonuses are useless without an ability.
        return u.id !== 'cron' || p.taken.some((t) => UPGRADES.find((q) => q.id === t)?.ability);
      });
      const pick = this.rng.shuffle(pool).slice(0, 3);
      // Make sure the first two choices include an ability while the slot is empty.
      if (!p.taken.some((t) => UPGRADES.find((q) => q.id === t)?.ability) && !pick.some((u) => u.ability)) pick[2] = this.rng.pick(UPGRADES.filter((u) => u.ability));
      this.offers[p.info.id] = pick.map((u) => u.id);
    }
    this.phase = 'upgrade';
    this.phaseEnd = this.now + BOSS.upgradeTime;
    this.emit(this.runMsg());
  }

  // ------------------------------------------------------------ attacks
  private launch(e0: Omit<Atk, 'id'>, name: string) {
    const lead = this.lead();
    const e: Atk = { ...e0, id: this.atkId++, t: Math.round((this.now + lead) * 1000) / 1000 };
    const api = this.api();
    if (!e.rev) CODE[e.mod].plan?.(api, e, e.p, new Rng(this.rng.seed()));
    const inst = instantiate(e, this.ctx());
    Object.assign(e0, { d: e.d, anc: e.anc });
    this.running.push({ e, inst, fresh: true, name });
    this.names.set(e.id, name);
    this.emit({ m: 'atk', e, name });
    return { id: e.id, dur: inst.dur + lead };
  }
  /** How far ahead to schedule an attack so that it reaches the slowest guest before it starts. */
  lead() {
    const rtt = Math.max(0, ...[...this.players.values()].map((p) => p.rtt));
    return clamp(rtt / 2 + NET.leadJitter, NET.lead, NET.leadMax);
  }
  private ctx(): SampleCtx {
    return {
      boss: (i, t) => this.bossAt(i, t), bodies: () => this.paths.length,
      player: (id) => { const c = this.players.get(id)?.car; return c ? { x: c[2], y: c[3] } : null; },
    };
  }
  private bossAt(i: number, t: number): Vec { return this.paths[Math.min(i, this.paths.length - 1)]?.at(t) ?? { x: ARENA.w / 2, y: ARENA.h / 2 }; }

  private targets(): Target[] {
    const out: Target[] = [];
    for (const p of this.players.values()) {
      const c = p.car;
      if (p.state !== 'alive' || !c) continue;
      const lag = clamp(this.now - c[1], 0, 0.25);
      out.push({ id: p.info.id, x: clamp(c[2] + c[4] * lag, 4, ARENA.w - 4), y: clamp(c[3] + c[5] * lag, 4, ARENA.h - 4), vx: c[4], vy: c[5], a: c[6] });
    }
    return out;
  }

  private api(): HostApi {
    return {
      now: this.now, rng: this.rng,
      targets: () => this.targets(),
      clouds: () => [...this.clouds].map(([id, c]) => ({ id, x: c.x, y: c.y })),
      boss: (i, t) => this.bossAt(i, t),
      patch: (e, k, v) => { e.d.k[k] = v; this.emit({ m: 'patch', id: e.id, k, v }); },
      hold: (bi, until) => this.hold(bi, until),
      dash: (bi, t0, dur, x, y) => {
        this.hold(bi, t0);
        const c = this.bossAt(bi, t0);
        this.pushSegs(bi, t0, [[t0, dur, c.x, c.y, x, y, 1]]);
        this.holdUntil[bi] = t0 + dur + 0.25;
      },
      spawn: (e: Atk, type: EntType, x: number, y: number, a: number, o: Partial<EntDef>) => {
        this.ents.push({ id: this.entId++, src: e.id, type, x, y, a, age: 0, phase: 0, r: 5, v: 60, turn: 2, life: 5, tele: 1, trail: 0, target: '', lean: 0, ...o });
      },
      clearExcept: (id) => this.clearAll([id, ...this.director!.persistentIds()]),
    };
  }

  // ------------------------------------------------------------ boss movement
  private pushSegs(bi: number, from: number, s: SegWire[]) {
    this.paths[bi].replace(from, s);
    this.emit({ m: 'seg', bi, from, s });
  }
  private hold(bi: number, until: number) {
    bi = Math.min(bi, this.paths.length - 1);
    const t = this.now + 0.02, c = this.bossAt(bi, t);
    this.pushSegs(bi, t, [[t, 0, c.x, c.y, c.x, c.y, 0]]);
    this.holdUntil[bi] = Math.max(this.holdUntil[bi], until);
  }
  /** Keep the wander path planned a few seconds ahead, so attacks know where the boss is going to be. */
  private movement() {
    const def = BOSSES[this.boss!.id].move, mul = DIFFICULTY.bossSpeed(this.tier, this.phaseIdx);
    this.paths.forEach((path, bi) => {
      if (this.phase === 'outro' || this.phase === 'upgrade') return;
      const add: SegWire[] = [];
      let end = Math.max(path.end, this.holdUntil[bi]);
      let at = path.at(1e9, { x: 0, y: 0 });
      while (end < this.now + 7) {
        const spread = 1 - def.center * 0.8;
        let x = ARENA.w / 2 + this.rng.range(-1, 1) * ARENA.w * 0.38 * spread, y = ARENA.h / 2 + this.rng.range(-1, 1) * ARENA.h * 0.33 * spread;
        if (this.paths.length > 1) {
          // Twins keep to opposite sides and slowly swap them.
          const a = end * 0.16 + bi * Math.PI + this.rng.range(-0.35, 0.35);
          x = ARENA.w / 2 + Math.cos(a) * ARENA.w * 0.265; y = ARENA.h / 2 + Math.sin(a) * ARENA.h * 0.27;
        }
        const dur = Math.max(0.6, hypot(x - at.x, y - at.y) / (def.speed * mul));
        const t0 = end + this.rng.range(def.rest[0], def.rest[1]) / mul;
        add.push([+t0.toFixed(3), +dur.toFixed(3), Math.round(at.x), Math.round(at.y), Math.round(x), Math.round(y), 0]);
        at = { x: Math.round(x), y: Math.round(y) };
        end = t0 + dur;
      }
      if (add.length) this.pushSegs(bi, add[0][0], add);
    });
  }

  // ------------------------------------------------------------ clouds and revives
  private eraseCloud(id: string) {
    const c = this.clouds.get(id), p = this.players.get(id);
    if (!c || !p) return;
    this.clouds.delete(id);
    p.state = 'out';
    this.emit({ m: 'state', id, s: 'out', x: c.x, y: c.y });
  }
  private updateClouds(dt: number) {
    const life = Math.max(CLOUD.fadeMin, CLOUD.fade - (this.tier - 1) * CLOUD.fadePerTier);
    for (const [id, c] of [...this.clouds]) {
      // Scraps at a wall cannot be driven around: they crawl towards the middle until the small circle around them fits into the arena.
      const R = CLOUD.inner;
      if (c.x < R || c.x > ARENA.w - R || c.y < R || c.y > ARENA.h - R) {
        const dx = ARENA.w / 2 - c.x, dy = ARENA.h / 2 - c.y, d = hypot(dx, dy) || 1;
        c.x += (dx / d) * CLOUD.drift * dt; c.y += (dy / d) * CLOUD.drift * dt;
      }
      let best = 0, from = c.from, busy = false, done = false;
      for (const p of this.players.values()) {
        const k = p.car, me = p.info.id;
        if (p.state !== 'alive' || !k) { c.by.delete(me); continue; }
        const dx = k[2] - c.x, dy = k[3] - c.y, d = hypot(dx, dy);
        // Out of the area: the lap is over, the next one starts where the rescuer comes back in.
        if (d >= CLOUD.radius) { c.by.delete(me); continue; }
        busy = true;
        const a = Math.atan2(dy, dx);
        let o = c.by.get(me);
        if (!o) c.by.set(me, o = { from: a, at: 0, lo: 0, hi: 0, last: null });
        if (d < CLOUD.core) o.last = null;
        else {
          // The same count as a lap around the boss (Client.lap): a full turn from the furthest point the other way.
          if (o.last !== null) o.at += clamp(wrapAngle(a - o.last), -0.6, 0.6);
          o.last = a;
          o.lo = Math.min(o.lo, o.at); o.hi = Math.max(o.hi, o.at);
        }
        const fwd = o.at - o.lo, back = o.hi - o.at, prog = (fwd >= back ? fwd : -back) / TAU;
        if (Math.abs(prog) >= 1) {
          this.clouds.delete(id);
          this.players.get(id)!.state = 'alive';
          p.stats.revives++;
          this.emit({ m: 'state', id, s: 'alive', x: c.x, y: c.y, by: me });
          done = true;
          break;
        }
        if (Math.abs(prog) > Math.abs(best)) { best = prog; from = o.from + (fwd >= back ? o.lo : o.hi); }
      }
      if (done) continue;
      c.prog = best; c.from = from;
      if (!busy) c.fade -= dt / life; // circling pauses the deletion
      if (c.fade <= 0) this.eraseCloud(id);
    }
  }

  // ------------------------------------------------------------ messages
  receive(from: string, msg: Msg) {
    const p = this.players.get(from);
    switch (msg.m) {
      case 'hello':
        // Tabs from before builds were stamped send no `v`; they are let in as before.
        if (msg.v !== undefined && msg.v !== BUILD) { this.emit({ m: 'deny', why: 'version' }, from); break; }
        this.addPlayer(from, msg.name, msg, false, msg.x === 1);
        break;
      case 'dmg': if (p && this.record && Array.isArray(msg.d)) this.record.damage(from, msg.d.slice(0, 300)); break;
      case 'net':
        if (p && NET_PATHS.includes(msg.path)) p.net = [msg.path, clamp(Math.round(msg.ms) || 0, 0, 120000)];
        break;
      case 'prof': this.setProfile(from, msg.name, msg); break;
      case 'ping':
        if (p && msg.r !== undefined) p.rtt = clamp(msg.r, 0, 2);
        this.emit({ m: 'pong', c: msg.c, h: this.now }, from);
        break;
      case 'bye': this.removePlayer(from); break;
      case 'car': {
        if (!p) break;
        if (p.car && msg.c[1] <= p.car[1]) break;
        const dist = msg.c[11];
        const d = dist < p.counted ? 0 : Math.min(dist - p.counted, 220);
        const laps = clamp(msg.c[14] - p.laps, 0, 2);
        p.counted = dist;
        p.laps = msg.c[14];
        p.car = msg.c;
        p.stats.hits = msg.c[12];
        // HP only ever goes up by a revive, a new boss or an upgrade: every drop is a loss.
        if (this.phase === 'fight' && p.state === 'alive' && msg.c[8] < p.hpSeen) p.stats.hurt += p.hpSeen - msg.c[8];
        p.hpSeen = msg.c[8];
        if (this.phase === 'fight' && p.state === 'alive') {
          const dmg = d + laps * LAP.damage;
          // Only what the boss really lost: the overkill of the last blow is nobody's.
          p.stats.damage += clamp(dmg, 0, Math.max(0, this.hp));
          this.hp -= dmg; p.stats.distance += d; p.stats.laps += laps;
        }
        break;
      }
      case 'died': {
        if (!p || p.state !== 'alive' || this.phase !== 'fight') break;
        p.state = 'dead';
        p.stats.deaths++;
        // The last car message is a little behind: what was left of the HP went in the blow that killed.
        p.stats.hurt += p.hpSeen; p.hpSeen = 0;
        p.stats.killer = msg.by === OUTSIDE ? 'the desktop' : this.names.get(msg.by) ?? '';
        this.lastKiller = msg.by === OUTSIDE ? 'The desktop' : BOSS_TEXT[this.boss!.id].name + (p.stats.killer ? ` (${p.stats.killer})` : '');
        this.lastKillerId = msg.by === OUTSIDE ? undefined : this.boss!.id;
        const x = clamp(msg.x, 20, ARENA.w - 20), y = clamp(msg.y, 20, ARENA.h - 20);
        this.clouds.set(from, { x, y, fade: 1, by: new Map(), prog: 0, from: -Math.PI / 2 });
        this.emit({ m: 'state', id: from, s: 'dead', x, y });
        break;
      }
      case 'wipe': {
        // The recharge is the player's own business, like hits and distance.
        if (p?.state !== 'alive' || this.phase !== 'fight') break;
        this.clearAll(this.director!.persistentIds(), from);
        this.director!.delay(this.now + 1.3);
        for (let i = 0; i < this.paths.length; i++) this.hold(i, this.now + 1); // a dash that was already announced is off
        break;
      }
      case 'pick': {
        const o = this.offers?.[from];
        if (!p || p.picked || this.phase !== 'upgrade' || !o?.[msg.i]) break;
        p.picked = true;
        p.taken.push(o[msg.i]);
        this.emit({ m: 'picked', n: [...this.players.values()].filter((q) => q.picked).length, of: this.players.size });
        break;
      }
    }
  }

  private snapshot() {
    const cars: CarWire[] = [];
    for (const p of this.players.values()) if (p.car) cars.push(p.car);
    this.emit({
      m: 'snap', t: this.now, hp: Math.max(0, Math.round(this.hp)),
      cl: [...this.clouds].map(([id, c]) => [id, Math.round(c.x * 10) / 10, Math.round(c.y * 10) / 10, Math.round(c.fade * 1000) / 1000, Math.round(c.prog * 1000) / 1000, Math.round(c.from * 100) / 100]),
      en: this.ents.map(packEnt), cars,
    });
  }

  /** Balance tools only. */
  debug() { return { running: this.running.map((r) => ({ mod: r.e.mod, name: r.name, left: r.e.t + r.inst.dur - this.now })), names: this.names }; }
}
