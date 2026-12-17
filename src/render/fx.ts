import type Phaser from 'phaser';
import { clamp01 } from '../core/math';

interface Scrap { x: number; y: number; vx: number; vy: number; a: number; va: number; c: number; s: number; t: number; life: number; k: number }

/** Torn scraps of paper and screen shake. Deliberately sparse: scraps mean that something was really torn. */
export class Fx {
  private scraps: Scrap[] = [];
  private trauma = 0;
  shakeX = 0;
  shakeY = 0;
  private reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  tear(x: number, y: number, n: number, speed: number, colors: readonly number[], size = 3) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.9, v = speed * (0.6 + Math.random() * 0.6);
      this.scraps.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, a: Math.random() * 6, va: (Math.random() - 0.5) * 12, c: colors[i % colors.length], s: size * (0.7 + Math.random() * 0.7), t: 0, life: 0.45 + Math.random() * 0.25, k: 0.4 + Math.random() * 0.4 });
    }
    if (this.scraps.length > 120) this.scraps.splice(0, this.scraps.length - 120);
  }
  shake(amount: number) { this.trauma = clamp01(Math.max(this.trauma, amount)); }

  update(dt: number) {
    this.trauma = Math.max(0, this.trauma - dt * 3);
    const m = this.trauma * this.trauma * 5 * (this.reduced ? 0.15 : 1);
    this.shakeX = (Math.random() * 2 - 1) * m;
    this.shakeY = (Math.random() * 2 - 1) * m;
    for (const p of this.scraps) {
      p.t += dt;
      const d = Math.exp(-3.5 * dt);
      p.vx *= d; p.vy *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt;
    }
    this.scraps = this.scraps.filter((p) => p.t < p.life);
  }
  draw(g: Phaser.GameObjects.Graphics) {
    for (const p of this.scraps) {
      // Shrinks away at the end, never fades: paper is opaque.
      const s = p.s * Math.min(1, (1 - p.t / p.life) * 3), c = Math.cos(p.a) * s, n = Math.sin(p.a) * s, k = p.k;
      g.fillStyle(p.c, 1);
      g.fillTriangle(p.x + c, p.y + n, p.x - n * k, p.y + c * k, p.x - c, p.y - n);
      g.fillTriangle(p.x + c, p.y + n, p.x + n * k * 0.8, p.y - c * k * 0.8, p.x - c, p.y - n);
    }
  }
}
