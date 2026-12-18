/** The best run of this browser, kept in localStorage and shown quietly in the menu. */

export interface BestRun { tier: number; bosses: number; /** Seconds. */ time: number }

const KEY = 'wakc-best';

export function loadBest(): BestRun | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!v || !Number.isFinite(v.tier) || !Number.isFinite(v.bosses) || !Number.isFinite(v.time)) return null;
    return { tier: v.tier, bosses: v.bosses, time: v.time };
  } catch { return null; }
}

/** Higher tier wins, then more bosses, then the faster run. Returns true when the record changed. */
export function saveBest(sum: { tier: number; bosses: { length: number }; time: number }): boolean {
  const run: BestRun = { tier: sum.tier, bosses: sum.bosses.length, time: Math.round(sum.time) };
  if (!run.bosses) return false; // nobody was deleted: not a record worth a slip
  const old = loadBest();
  const better = !old || run.tier > old.tier || (run.tier === old.tier && (run.bosses > old.bosses || (run.bosses === old.bosses && run.time < old.time)));
  if (!better) return false;
  try { localStorage.setItem(KEY, JSON.stringify(run)); } catch { return false; }
  return true;
}
