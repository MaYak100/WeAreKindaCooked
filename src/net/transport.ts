import type { Msg, NetPath } from './messages';

/**
 * Everything the game knows about networking. A room is a set of peers that can send small JSON messages to each other.
 * To add another backend (e.g. a WebSocket relay) implement this interface and add it to createTransport().
 */
export interface Transport {
  readonly selfId: string;
  /** Send to one peer, or to everybody when `to` is omitted. */
  send(msg: Msg, to?: string): void;
  onMessage: (from: string, msg: Msg) => void;
  onPeerJoin: (id: string) => void;
  onPeerLeave: (id: string) => void;
  /** Something went wrong that the player should know about. `code` is short and stable, for the statistics. */
  onProblem: (text: string, code: string) => void;
  /** How the connection to this peer goes, once it is up. */
  path?(id: string): Promise<NetPath>;
  close(): void;
}

export type TransportKind = 'webrtc' | 'local' | 'solo';

export class SoloTransport implements Transport {
  readonly selfId = 'solo';
  onMessage = () => {};
  onPeerJoin = () => {};
  onPeerLeave = () => {};
  onProblem = () => {};
  send() {}
  close() {}
}

export async function createTransport(kind: TransportKind, code: string): Promise<Transport> {
  if (kind === 'solo') return new SoloTransport();
  if (kind === 'local') return new (await import('./broadcast')).BroadcastTransport(code);
  return (await import('./webrtc')).createWebRtc(code); // loaded on demand: solo play never touches the network
}

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no look-alikes (0/O, 1/I/L)
export const CODE_LENGTH = 4;
export function newRoomCode() {
  const b = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return [...b].map((v) => ALPHABET[v % ALPHABET.length]).join('');
}
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
