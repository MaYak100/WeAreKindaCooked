import { ARENA } from '../config/game';
import { clamp01, smooth } from '../core/math';
import type { Vec } from '../core/types';
import type { SegWire } from '../net/messages';

/** Boss movement as a list of announced segments: identical on all machines at any host time, past or near future. */
export class BossPath {
  segs: SegWire[] = [];

  at(t: number, out: Vec = { x: ARENA.w / 2, y: ARENA.h / 2 }): Vec {
    const s = this.segs;
    let i = s.length - 1;
    while (i > 0 && s[i][0] > t) i--;
    const q = s[i];
    if (!q) return out;
    const u = q[1] > 0 ? clamp01((t - q[0]) / q[1]) : 1;
    const k = q[6] ? u : smooth(u);
    out.x = q[2] + (q[4] - q[2]) * k;
    out.y = q[3] + (q[5] - q[3]) * k;
    return out;
  }
  /** Replace everything that starts at or after `from`. */
  replace(from: number, add: SegWire[]) {
    while (this.segs.length && this.segs[this.segs.length - 1][0] >= from) this.segs.pop();
    this.segs.push(...add);
    if (this.segs.length > 80) this.segs.splice(0, this.segs.length - 80);
  }
  get end() { const q = this.segs[this.segs.length - 1]; return q ? q[0] + q[1] : 0; }
}
