import { BUILD, STATS_URL } from '../config/net';
import { RECORD_V, type FightRecord } from '../sim/record';

/** A player could not get into a room, or lost it. `why` is a short stable code. */
export interface NetFail { v: number; kind: 'netfail'; build: string; mode: string; why: string }

/**
 * Fire and forget to the statistics endpoint. A beacon survives the tab closing; plain text needs no CORS preflight.
 * Never throws and never waits: statistics must not get in the way of the game.
 */
export function sendStats(body: FightRecord | NetFail) {
  if (!STATS_URL) return;
  try {
    const s = JSON.stringify(body);
    if (s.length > 60_000) return; // the worker refuses more, and keepalive requests are limited to 64 KB
    if (navigator.sendBeacon?.(STATS_URL, new Blob([s], { type: 'text/plain' }))) return;
    void fetch(STATS_URL, { method: 'POST', body: s, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(() => {});
  } catch { /* nothing to do */ }
}

export const netFail = (mode: string, why: string): NetFail => ({ v: RECORD_V, kind: 'netfail', build: BUILD, mode, why });
