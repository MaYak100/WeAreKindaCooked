/**
 * Connection settings. STUN is enough for most home networks.
 * Players behind strict NATs need TURN: set VITE_TURN_URL to an endpoint that returns short-lived
 * credentials (see worker/turn.js and README.md). Nothing secret belongs in this file.
 */
export const ICE = {
  stun: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'],
  turnUrl: (import.meta.env?.VITE_TURN_URL as string | undefined) || '',
  /** Do not delay joining a room for longer than this when the TURN endpoint is slow or down. */
  turnTimeoutMs: 2500,
};

/** Where fight records and connection failures go (worker/turn.js, path /stats). Empty: nothing is sent. Set VITE_STATS_URL at build time. */
export const STATS_URL = (import.meta.env?.VITE_STATS_URL as string | undefined) || '';

/** Id of this build (set by vite.config.ts on `npm run build`, 'dev' otherwise). A host only lets in guests of the same build. */
export const BUILD = (import.meta.env?.VITE_BUILD as string | undefined) || 'dev';
