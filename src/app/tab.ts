/** The browser tab: the player's own virus as the favicon, the boss's name in the title during a fight. */
import { type Look } from '../config/skins';
import { lookKey } from '../render/paper/virus';
import { virusAvatar } from '../ui/avatar';

const NAME = 'We Are Kinda Cooked';
const S = 64; // favicon raster, px
let look = '';
let link: HTMLLinkElement | null = null;

export function tabTitle(boss?: string) {
  const t = boss ? `${boss} · ${NAME}` : NAME;
  if (document.title !== t) document.title = t;
}

/** Rasterises the paper virus (the same stack of canvases as the menu avatar) into a small PNG icon. */
export function tabIcon(me: Look) {
  const k = lookKey(me);
  if (k === look) return;
  look = k;
  try {
    const [shadow, body, eyes] = Array.from(virusAvatar(me, S).el.querySelectorAll('canvas'));
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d')!;
    // The raster is 24 units across (19 of sticker + room for the shadow); crop a little closer for a 16 px tab.
    const z = S * 1.06, o = (S - z) / 2 - S * 0.025, u = z / 24;
    // Nose down, as everywhere outside the arena; the eyes sit at the front edge, as in the game (EYES_FORWARD).
    const put = (im: CanvasImageSource, dx: number, dy: number) => { g.save(); g.translate(o + dx * u + z / 2, o + dy * u + z / 2); g.rotate(Math.PI); g.drawImage(im, -z / 2, -z / 2, z, z); g.restore(); };
    put(shadow, 1.2, 1.8); put(body, 0, 0); put(eyes, 0, 3);
    link ??= document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.append(link); }
    link.type = 'image/png';
    link.href = c.toDataURL('image/png');
  } catch { look = ''; /* keep the static icon */ }
}
