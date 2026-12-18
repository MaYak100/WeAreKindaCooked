import { NET } from '../config/game';
import { BUILD } from '../config/net';
import type { SkinId } from '../config/skins';
import type { Msg } from '../net/messages';
import { netFail, sendStats } from '../net/stats';
import { createTransport, type Transport, type TransportKind } from '../net/transport';
import { Client, type GameEvent } from '../sim/client';
import { Host } from '../sim/host';
import type { CarInput } from '../sim/car';
import { HostClock } from './clock';

export interface SessionOptions {
  kind: TransportKind; code: string; host: boolean; name: string; color: number; skin: SkinId;
  /** Bot, god mode or a forced boss/tier: the statistics keep this player apart. */
  test?: boolean;
  onEvent: (e: GameEvent) => void;
  onProblem: (text: string) => void;
  /** The session is over for this player (host gone, room full, not found...). */
  onClosed: (reason: string) => void;
}

/** One room: transport + (maybe) host + own client. */
export class Session {
  client!: Client;
  host: Host | null = null;
  clock = new HostClock();
  hostId = '';
  private net!: Transport;
  private lastHost = 0;
  private lastSeen = new Map<string, number>();
  private pingAt = 0;
  private pings = 0;
  private helloAt = HostClock.local() + 1.5;
  private closed = false;
  private createdAt = HostClock.local();
  /** When joining began (before the transport was even up), and whether the way to the host was reported. */
  private openedAt = HostClock.local();
  private netSent = false;
  private problems = new Set<string>();

  private constructor(private o: SessionOptions) {}

  static async open(o: SessionOptions): Promise<Session> {
    const s = new Session(o);
    s.net = await createTransport(o.kind, o.code);
    s.init();
    return s;
  }
  /** Statistics: 'online', 'local' (tabs of one browser) or 'solo'. */
  private get mode() { return this.o.kind === 'webrtc' ? 'online' : this.o.kind; }
  private reportFail(why: string) {
    if (this.o.kind !== 'webrtc' || this.o.test || this.problems.has(why)) return;
    this.problems.add(why);
    sendStats(netFail(this.mode, why));
  }
  get selfId() { return this.net.selfId; }
  get connected() { return !!this.host || (!!this.hostId && this.clock.synced); }

  private init() {
    const me = this.net.selfId;
    this.client = new Client(me, (m, to) => this.fromClient(m, to), this.o.onEvent);
    this.net.onMessage = (from, m) => this.receive(from, m);
    this.net.onProblem = (text, code) => { this.reportFail(code); this.o.onProblem(text); };
    this.net.onPeerJoin = (id) => { if (!this.host) this.net.send(this.hello(), id); };
    this.net.onPeerLeave = (id) => this.left(id);
    if (this.o.host) {
      this.hostId = me;
      this.host = new Host((m, to) => this.fromHost(m, to));
      this.host.recordMode = this.mode;
      this.host.onRecord = (r) => sendStats(r);
      this.clock.synced = true;
      this.host.addPlayer(me, this.o.name, this.o.color, true, this.o.skin, !!this.o.test);
    }
    addEventListener('pagehide', this.close);
  }

  private hello(): Msg { return { m: 'hello', name: this.o.name, color: this.o.color, skin: this.o.skin, v: BUILD, x: this.o.test ? 1 : undefined }; }

  /** Once the clock is synced: tell the host how long joining took and whether it goes through TURN. The pair settles in a few seconds. */
  private reportPath() {
    this.netSent = true;
    const ms = Math.round((HostClock.local() - this.openedAt) * 1000), host = this.hostId;
    setTimeout(async () => {
      if (this.closed) return;
      const path = (await this.net.path?.(host)) ?? 'unknown';
      this.net.send({ m: 'net', path, ms }, host);
    }, 3000);
  }

  private fromHost(m: Msg, to?: string) {
    if (!to || to === this.selfId) this.client.receive(this.selfId, m);
    if (to !== this.selfId) this.net.send(m, to);
  }
  private fromClient(m: Msg, to: 'host' | 'all' | string) {
    if (this.host && (to === 'host' || to === 'all')) this.host.receive(this.selfId, m);
    if (to === 'all') this.net.send(m);
    else if (to !== 'host') this.net.send(m, to);
    else if (!this.host && this.hostId) this.net.send(m, this.hostId);
  }

  private receive(from: string, m: Msg) {
    const now = HostClock.local();
    this.lastSeen.set(from, now);
    if (this.host) {
      if (m.m === 'car' || m.m === 'bump') this.client.receive(from, m);
      if (m.m !== 'bump') this.host.receive(from, m);
      return;
    }
    if (m.m === 'roster' && !this.hostId) { this.hostId = from; }
    if (from === this.hostId) this.lastHost = now;
    switch (m.m) {
      case 'hello': case 'prof': case 'ping': case 'pick': case 'died': case 'wipe': case 'dmg': case 'net': return; // meant for the host
      case 'deny':
        if (m.why === 'version') { this.reportFail('version'); this.finish('The host has a newer version of the game. Reload the page and join again.'); }
        else this.finish('That room is full. Four viruses is a pandemic, five is a crowd.');
        return;
      case 'bye': if (from === this.hostId) this.left(from); return;
      case 'pong': this.clock.pong(m.c, m.h); return;
      case 'car': case 'bump': this.client.receive(from, m); return;
      default: if (from === this.hostId) this.client.receive(from, m);
    }
  }

  private left(id: string) {
    this.lastSeen.delete(id);
    if (this.host) this.host.removePlayer(id);
    else if (id === this.hostId) this.finish('The host closed the laptop. The run is over for everyone.');
  }

  setProfile(name: string, color: number, skin: SkinId) { Object.assign(this.o, { name, color, skin }); this.fromClient({ m: 'prof', name, color, skin }, 'host'); }
  startRun() { this.host?.start(this.clock.now()); }
  toLobby() { this.host?.toLobby(); }

  /** Attack lab: the world stands still while a note is being typed. */
  paused = false;
  private lastLocal = HostClock.local();

  /** Simulation step. Called from requestAnimationFrame, or from a worker timer while the tab is hidden. */
  update(dt: number, input: CarInput) {
    if (this.closed) return;
    const local = HostClock.local(), real = local - this.lastLocal;
    this.lastLocal = local;
    if (this.paused) { this.clock.hold(real); return; }
    this.clock.update(dt);
    if (!this.host) {
      if (this.hostId && local >= this.pingAt) {
        this.pingAt = local + (this.pings++ < 8 ? 0.15 : 1.5);
        this.net.send({ m: 'ping', c: local, r: Math.round(this.clock.typical * 1000) / 1000 }, this.hostId);
      }
      if (!this.hostId && local >= this.helloAt) { this.helloAt = local + 2; this.net.send(this.hello()); }
      if (!this.hostId && local - this.createdAt > 25) {
        this.reportFail('nobody');
        return this.finish(`Nobody answered in room ${this.o.code}. Check the code, or ask the host to keep the tab open.`);
      }
      if (this.hostId && this.lastHost && local - this.lastHost > NET.timeout) { this.reportFail('timeout'); return this.finish('Lost the host. The connection timed out.'); }
      if (!this.clock.synced) return;
      if (!this.netSent) this.reportPath();
    } else {
      for (const [id, t] of this.lastSeen) if (local - t > NET.timeout) { this.left(id); }
      this.host.update(this.clock.now(), dt);
    }
    this.client.update(this.clock.now(), dt, input);
  }

  private finish(reason: string) { if (this.closed) return; this.close(); this.o.onClosed(reason); }
  close = () => {
    if (this.closed) return;
    this.closed = true;
    removeEventListener('pagehide', this.close);
    this.host?.leave(); // a fight in progress is recorded up to here
    this.net.send({ m: 'bye' });
    // Give the goodbye a moment to leave before the channel goes down.
    setTimeout(() => this.net.close(), 150);
  };
}
