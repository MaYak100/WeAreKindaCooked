import type { TagId } from '../config/tags';

export interface AwardStats { id: string; damage: number; revives: number; laps: number; hurt: number }

type Cat = 'damage' | 'revives' | 'laps' | 'hurt';
/** Also the order a player's tags are shown in, and the tie-break for a runner-up. */
const CATS: Cat[] = ['damage', 'revives', 'laps', 'hurt'];

/**
 * Award tags for the summary. Solo: none. Otherwise everybody gets at least one:
 * - the leader of every category (value above zero; a tie gives it to all tied);
 * - Absolute instead of both, for a leader in damage AND revives;
 * - a player still without a tag gets the runner-up tag where they placed best (by rank, then by the share of the leader's value);
 * - and if every value of theirs is zero, Idle Process.
 */
export function assignTags(players: AwardStats[]): Record<string, TagId[]> {
  const out: Record<string, TagId[]> = {};
  if (players.length < 2) return out;
  const val = (p: AwardStats, c: Cat) => (Number.isFinite(p[c]) ? Math.max(0, p[c]) : 0);
  const max = Object.fromEntries(CATS.map((c) => [c, Math.max(0, ...players.map((p) => val(p, c)))])) as Record<Cat, number>;
  const leads = (p: AwardStats, c: Cat) => max[c] > 0 && val(p, c) === max[c];
  for (const p of players) {
    const tags: TagId[] = [];
    const abs = leads(p, 'damage') && leads(p, 'revives');
    if (abs) tags.push('absolute');
    for (const c of CATS) if (leads(p, c) && !(abs && (c === 'damage' || c === 'revives'))) tags.push(c);
    out[p.id] = tags;
  }
  for (const p of players) {
    if (out[p.id].length) continue;
    let best: { c: Cat; rank: number; share: number } | null = null;
    for (const c of CATS) {
      const v = val(p, c);
      if (v <= 0) continue;
      // Dense rank: how many different values are above this one.
      const rank = 1 + new Set(players.map((q) => val(q, c)).filter((x) => x > v)).size;
      const share = v / max[c];
      if (!best || rank < best.rank || (rank === best.rank && share > best.share)) best = { c, rank, share };
    }
    out[p.id] = [best ? (`${best.c}2` as TagId) : 'idle'];
  }
  return out;
}
