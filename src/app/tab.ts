/** The browser tab: the player's own virus as the favicon, the boss's name in the title during a fight. */
import type { SkinId } from '../config/skins';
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
export function tabIcon(color: number, skin: SkinId) {
  const k = `${color}|${skin}`;
  if (k === look) return;
  look = k;
  try {
    const [shadow, body, eyes] = Array.from(virusAvatar(color, skin, S).el.querySelectorAll('canvas'));
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d')!;
    // The raster is 24 units across (19 of sticker + room for the shadow); crop a little closer for a 16 px tab.
    const z = S * 1.06, o = (S - z) / 2 - S * 0.025, u = z / 24;
    g.drawImage(shadow, o + 1.2 * u, o + 1.8 * u, z, z);
    g.drawImage(body, o, o, z, z);
    g.drawImage(eyes, o, o - 3 * u, z, z); // the eyes sit at the front edge, as in the game (EYES_FORWARD)
    link ??= document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.append(link); }
    link.type = 'image/png';
    link.href = c.toDataURL('image/png');
  } catch { look = ''; /* keep the static icon */ }
}
