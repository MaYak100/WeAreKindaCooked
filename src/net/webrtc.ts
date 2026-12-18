import { joinRoom } from 'trystero';
import { NET } from '../config/game';
import { ICE } from '../config/net';
import type { Msg, NetPath } from './messages';
import type { Transport } from './transport';

/** Optional TURN: ask the configured endpoint for short-lived credentials. Any failure just means "no TURN". */
async function turnServers(): Promise<RTCIceServer[]> {
  if (!ICE.turnUrl) return [];
  try {
    const r = await fetch(ICE.turnUrl, { method: 'POST', signal: AbortSignal.timeout(ICE.turnTimeoutMs) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    return ([] as RTCIceServer[]).concat(j.iceServers ?? []);
  } catch (e) {
    console.warn('TURN is configured but unavailable, continuing without it:', e);
    return [];
  }
}

/** Direct or through TURN: the candidate pair the connection actually uses. */
async function pathTo(pc: RTCPeerConnection | null): Promise<NetPath> {
  if (!pc) return 'unknown';
  try {
    const stats = await pc.getStats();
    let pair: any = null;
    stats.forEach((s: any) => { if (s.type === 'transport' && s.selectedCandidatePairId) pair = stats.get(s.selectedCandidatePairId); });
    if (!pair) stats.forEach((s: any) => { if (s.type === 'candidate-pair' && s.state === 'succeeded' && (s.nominated || s.selected)) pair ??= s; });
    if (!pair) return 'unknown';
    const kind = (id: string) => (stats.get(id) as any)?.candidateType;
    return kind(pair.localCandidateId) === 'relay' || kind(pair.remoteCandidateId) === 'relay' ? 'relay' : 'direct';
  } catch { return 'unknown'; }
}

/** Peer-to-peer data channels. Public Nostr relays are only used to introduce the peers to each other. */
export async function createWebRtc(code: string): Promise<Transport> {
  const iceServers = [{ urls: ICE.stun } as RTCIceServer, ...(await turnServers())];
  // identity 'none': every tab is a separate player, nothing is stored in the browser.
  const room = joinRoom({ appId: NET.appId, identity: 'none', password: 'wakc-' + code, rtcConfig: { iceServers }, relayConfig: { redundancy: NET.relays } }, code);
  const { peerId } = await room.getSelf();
  const action = room.makeAction<any>('g');

  const t: Transport = {
    selfId: peerId,
    onMessage: () => {}, onPeerJoin: () => {}, onPeerLeave: () => {}, onProblem: () => {},
    send(msg: Msg, to?: string) { action.send(msg as any, to ? { target: to } : undefined).catch(() => { /* the peer has just left */ }); },
    close() { void room.leave(); },
    path: (id) => pathTo(room.getPeers()[id]?.connection ?? null),
  };
  action.onMessage((data, ctx) => t.onMessage(ctx.peerId, data as Msg));
  room.onPeerLeave(({ peerId: id }) => t.onPeerLeave(id));
  // Handlers are attached by the owner right after this function returns; only then replay early joins.
  setTimeout(() => room.onPeerJoin(({ peerId: id }) => t.onPeerJoin(id), { replay: true }), 0);
  room.onError((e) => {
    console.warn('[net]', e.code, e.message);
    if (e.code === 'peer-connect-failed') t.onProblem('A strict network is blocking the connection. The host may need to set up TURN.', e.code);
    if (e.code === 'relay-failed') t.onProblem('Cannot reach the matchmaking relays.', e.code);
  });
  return t;
}
