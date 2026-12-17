/**
 * Connection settings. STUN is enough for most home networks.
 * Players behind strict NATs need TURN: set VITE_TURN_URL to an endpoint that returns short-lived
 * credentials (see worker/turn.js and CLAUDE.md). Nothing secret belongs in this file.
 */
export const ICE = {
  stun: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'],
  turnUrl: (import.meta.env?.VITE_TURN_URL as string | undefined) || '',
  /** Do not delay joining a room for longer than this when the TURN endpoint is slow or down. */
  turnTimeoutMs: 2500,
};
