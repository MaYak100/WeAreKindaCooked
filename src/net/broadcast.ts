import type { Msg } from './messages';
import type { Transport } from './transport';

type Wire = { f: string; to?: string; k: 'hi' | 'yo' | 'bye' | 'msg'; m?: Msg };

/** Tabs of one browser talk through a BroadcastChannel. For testing multiplayer without any network. */
export class BroadcastTransport implements Transport {
  readonly selfId = 'tab-' + Math.random().toString(36).slice(2, 8);
  onMessage: Transport['onMessage'] = () => {};
  onPeerJoin: Transport['onPeerJoin'] = () => {};
  onPeerLeave: Transport['onPeerLeave'] = () => {};
  onProblem: Transport['onProblem'] = () => {};
  private ch: BroadcastChannel;
  private peers = new Set<string>();
  private bye = () => this.post({ f: this.selfId, k: 'bye' });

  constructor(code: string) {
    this.ch = new BroadcastChannel('wakc-' + code);
    this.ch.onmessage = (ev) => this.receive(ev.data as Wire);
    addEventListener('pagehide', this.bye);
    // Let the owner attach its handlers first.
    setTimeout(() => this.post({ f: this.selfId, k: 'hi' }), 0);
  }
  private post(w: Wire) { try { this.ch.postMessage(w); } catch { /* channel already closed */ } }
  private meet(id: string) { if (!this.peers.has(id)) { this.peers.add(id); this.onPeerJoin(id); } }
  private receive(w: Wire) {
    if (w.f === this.selfId || (w.to && w.to !== this.selfId)) return;
    if (w.k === 'hi') { this.post({ f: this.selfId, to: w.f, k: 'yo' }); this.meet(w.f); }
    else if (w.k === 'yo') this.meet(w.f);
    else if (w.k === 'bye') { if (this.peers.delete(w.f)) this.onPeerLeave(w.f); }
    else this.onMessage(w.f, w.m!);
  }
  send(m: Msg, to?: string) { this.post({ f: this.selfId, to, k: 'msg', m }); }
  path = async () => 'local' as const;
  close() { this.bye(); removeEventListener('pagehide', this.bye); this.ch.close(); }
}
