import Phaser from 'phaser';
import type { Piece } from './paper/api';

/**
 * Turns vector pieces into textures, once per key. Resolution is fixed at boot from the screen, so a resize never rebuilds art.
 * Every image made from a piece is shown at scale 1 / res and therefore keeps its size in game units.
 */
export const res = Math.min(8, Math.max(3, Math.ceil((Math.max(screen.height, 720) * (window.devicePixelRatio || 1)) / 316)));
const PAD = 2;

export function pieceTex(s: Phaser.Scene, key: string, make: () => Piece): string {
  if (!s.textures.exists(key)) {
    const p = make(), w = Math.ceil(p.w * res) + PAD * 2, h = Math.ceil(p.h * res) + PAD * 2;
    const t = s.textures.createCanvas(key, w, h)!, c = t.getContext();
    c.translate(w / 2, h / 2);
    c.scale(res, res);
    p.draw(c);
    t.refresh();
  }
  return key;
}

/** Offset of the hard paper shadow, game units. */
export const SHADOW = { x: 1.2, y: 1.8, alpha: 0.42, color: 0x07051a };

/** Reusable images for things that appear and disappear every frame. Each one brings its own paper shadow. */
export class SpritePool {
  private list: { im: Phaser.GameObjects.Image; sh: Phaser.GameObjects.Image }[] = [];
  private n = 0;
  constructor(private scene: Phaser.Scene, private layer: Phaser.GameObjects.Layer) {}
  begin() { this.n = 0; }
  /** `lift` scales the shadow offset: 0 = lies flat, no shadow. */
  put(key: string, x: number, y: number, rot = 0, scale = 1, alpha = 1, lift = 1, scaleY = scale): Phaser.GameObjects.Image {
    let q = this.list[this.n];
    if (!q) {
      const sh = this.scene.make.image({ key, add: false }).setTint(SHADOW.color).setTintMode(Phaser.TintModes.FILL), im = this.scene.make.image({ key, add: false });
      this.layer.add(sh); this.layer.add(im);
      q = { im, sh };
      this.list.push(q);
    }
    this.n++;
    const k = 1 / res;
    q.sh.setTexture(key).setPosition(x + SHADOW.x * lift, y + SHADOW.y * lift).setRotation(rot).setScale(scale * k, scaleY * k).setAlpha(SHADOW.alpha * alpha).setVisible(lift > 0);
    return q.im.setTexture(key).setPosition(x, y).setRotation(rot).setScale(scale * k, scaleY * k).setAlpha(alpha).setVisible(true).clearTint();
  }
  end() { for (let i = this.n; i < this.list.length; i++) { this.list[i].im.setVisible(false); this.list[i].sh.setVisible(false); } }
}
