/**
 * A player's build: the taken upgrades as tiny glyph stickers, repeated picks stacked as "x2".
 * Used on the HUD cards (capped, the rest as "+N") and on the summary (all of them).
 */
import { UPGRADES } from '../config/upgrades';
import { h } from './dom';
import './build.css';

/** Picks grouped by upgrade, in the order they were first taken. Unknown ids (a newer peer) are skipped. */
export function groupBuild(taken: readonly string[]): { id: string; n: number }[] {
  const out: { id: string; n: number }[] = [];
  for (const id of taken) {
    if (!UPGRADES.some((u) => u.id === id)) continue;
    const g = out.find((q) => q.id === id);
    if (g) g.n++; else out.push({ id, n: 1 });
  }
  return out;
}

/** Fills `row` with the stickers. `cap`: at most this many stickers, the last place goes to "+N" when there are more. */
export function fillBuild(row: HTMLElement, taken: readonly string[], cap = Infinity) {
  const groups = groupBuild(taken);
  const shown = groups.length > cap ? groups.slice(0, Math.max(0, cap - 1)) : groups;
  const rest = groups.slice(shown.length);
  const kids: HTMLElement[] = shown.map((g, i) => {
    const u = UPGRADES.find((q) => q.id === g.id)!;
    const label = u.name + (g.n > 1 ? ` x${g.n}` : '');
    return h('span', 'up' + (u.ability ? ' up--ability' : ''), { title: label, 'aria-label': label, role: 'img', style: `--up-tilt: ${((i * 5) % 7) - 3}deg` },
      h('span', 'up-glyph', null, u.glyph), g.n > 1 ? h('span', 'up-n', null, `x${g.n}`) : null);
  });
  if (rest.length) {
    const names = rest.map((g) => UPGRADES.find((q) => q.id === g.id)!.name + (g.n > 1 ? ` x${g.n}` : '')).join(', ');
    kids.push(h('span', 'up up--more', { title: names, 'aria-label': names, role: 'img' }, `+${rest.reduce((a, g) => a + g.n, 0)}`));
  }
  row.replaceChildren(...kids);
  row.hidden = !kids.length;
}
