import { lerp } from '../core/math';

/** Estimates the host clock from ping round trips. On the host itself the offset is 0. */
export class HostClock {
  offset = 0;
  synced = false;
  rtt = 0;
  /** A round trip that 3 of 4 recent pings beat: what the host plans its events around. */
  typical = 0;
  private samples: { rtt: number; off: number }[] = [];
  private target = 0;

  static local() { return performance.now() / 1000; }
  now() { return HostClock.local() + this.offset; }

  pong(sentAt: number, hostTime: number) {
    const now = HostClock.local(), rtt = now - sentAt;
    this.samples.push({ rtt, off: hostTime + rtt / 2 - now });
    if (this.samples.length > 12) this.samples.shift();
    // The fastest round trip is the least distorted one.
    const best = this.samples.reduce((a, b) => (b.rtt < a.rtt ? b : a));
    this.target = best.off;
    this.rtt = best.rtt;
    const sorted = this.samples.map((s) => s.rtt).sort((a, b) => a - b);
    this.typical = sorted[Math.floor((sorted.length - 1) * 0.75)];
    if (!this.synced || Math.abs(this.target - this.offset) > 0.25) { this.offset = this.target; this.synced = true; }
  }
  /** Freeze time (attack lab, solo host only). */
  hold(dt: number) { this.offset -= dt; this.target -= dt; }
  /** Glide towards the new estimate so that time never jumps. */
  update(dt: number) { this.offset = lerp(this.offset, this.target, Math.min(1, dt * 2)); }
}
