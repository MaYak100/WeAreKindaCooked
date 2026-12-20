/**
 * Award tags on the summary: small stickers hanging by one pin, a drawn pictogram and no text.
 * Name and description come in a paper tooltip on hover or focus. Texts and colours: src/config/tags.ts.
 */
import { TAGS, type TagId } from '../config/tags';
import { tagText } from '../text';
import { h } from './dom';
import { slip } from './slip';
import './summary.css';

const SVG = 'http://www.w3.org/2000/svg';

/** Pictograms on a 24x24 grid. `I` is filled with the ink tone, `P` with the paper (holes cut back out). */
type Shape = { d: string; fill?: 'I' | 'P'; stroke?: number };
const CHIP: Shape[] = [
  { d: 'M7 6h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z' },
  { d: 'M8.6 2.5h2v3h-2zM13.4 2.5h2v3h-2zM8.6 18.5h2v3h-2zM13.4 18.5h2v3h-2zM2.5 8.6h3v2h-3zM2.5 13.4h3v2h-3zM18.5 8.6h3v2h-3zM18.5 13.4h3v2h-3z' },
  { d: 'M10 10h4v4h-4z', fill: 'P' },
];
const RESTORE: Shape[] = [
  { d: 'M18.2 13.2A6.4 6.4 0 1 1 15.6 6.8', stroke: 3 },
  { d: 'M13 3.4l6.6 1.6-3.2 5.8z' },
  { d: 'M10.6 9.4h2.8v1.8h1.8V14h-1.8v1.8h-2.8V14H8.8v-2.8h1.8z' },
];
const LOOP: Shape[] = [
  { d: 'M12 12c-2.2-3.6-7.6-3.6-7.6 0s5.4 3.6 7.6 0 7.6-3.6 7.6 0-5.4 3.6-7.6 0z', stroke: 2.8 },
];
const BSOD: Shape[] = [
  { d: 'M5.5 7h3.2v3.2H5.5zM5.5 14h3.2v3.2H5.5z' },
  { d: 'M17 4.5q-5.2 7.5 0 15', stroke: 3 },
];
const CROWN: Shape[] = [
  { d: 'M3.5 17L4.6 7.4l4.6 4.4L12 5l2.8 6.8 4.6-4.4 1.1 9.6z' },
  { d: 'M3.5 18.4h17v2.6h-17z' },
  { d: 'M11 13h2v2h-2z', fill: 'P' },
];
const GLASS: Shape[] = [
  { d: 'M6.5 3.5h11v2.6l-4 5.9 4 5.9v2.6h-11v-2.6l4-5.9-4-5.9z' },
  { d: 'M9.6 6.3h4.8L12 9.8zM9 18.4l3-3.6 3 3.6z', fill: 'P' },
];
const ICONS: Record<TagId, Shape[]> = {
  absolute: CROWN, damage: CHIP, damage2: CHIP, revives: RESTORE, revives2: RESTORE,
  laps: LOOP, laps2: LOOP, hurt: BSOD, hurt2: BSOD, idle: GLASS,
};

function pictogram(id: TagId): SVGSVGElement {
  const t = TAGS[id];
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const s of ICONS[id]) {
    const p = document.createElementNS(SVG, 'path');
    p.setAttribute('d', s.d);
    const col = s.fill === 'P' ? t.paper : t.ink;
    if (s.stroke) {
      p.setAttribute('fill', 'none'); p.setAttribute('stroke', col); p.setAttribute('stroke-width', String(s.stroke));
      p.setAttribute('stroke-linecap', 'butt'); p.setAttribute('stroke-linejoin', 'round');
    } else p.setAttribute('fill', col);
    svg.append(p);
  }
  return svg;
}

/** The one tooltip of a screen: a small white slip that follows the tag under the pointer or focus. */
export function tagTooltip(host: HTMLElement) {
  const wrap = h('div', 'tag-tip-wrap', { role: 'tooltip' });
  const s = slip({ paper: 'white', cls: 'tag-tip', cut: 5, tilt: -1.5 });
  const name = h('b', 'tag-tip-name'), desc = h('span', 'tag-tip-desc');
  s.face.append(name, desc);
  wrap.append(s.root);
  wrap.hidden = true;
  host.append(wrap);
  let cur: HTMLElement | null = null;
  const show = (el: HTMLElement) => {
    const id = el.dataset.tag as TagId;
    if (!TAGS[id]) return;
    const t = tagText(id);
    cur = el;
    name.textContent = t.name; desc.textContent = t.desc;
    wrap.hidden = false;
    // Placed in the host's box (it may be moving or transformed), kept inside the viewport.
    const r = el.getBoundingClientRect(), o = host.getBoundingClientRect(), w = wrap.offsetWidth, hh = wrap.offsetHeight;
    const x = Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2));
    const y = r.top - hh - 6 >= 6 ? r.top - hh - 6 : r.bottom + 6;
    wrap.style.left = `${x - o.left}px`; wrap.style.top = `${y - o.top}px`;
  };
  const hide = (el: HTMLElement) => { if (cur === el) { cur = null; wrap.hidden = true; } };
  return {
    attach(el: HTMLElement) {
      el.addEventListener('pointerenter', () => show(el));
      el.addEventListener('pointerleave', () => hide(el));
      el.addEventListener('focus', () => show(el));
      el.addEventListener('blur', () => hide(el));
    },
    hide() { cur = null; wrap.hidden = true; },
  };
}

/** One hanging tag sticker. `i` varies the pin corner, the tilt and the sway, the same way every time. */
export function tagSticker(id: TagId, i: number): HTMLElement {
  const t = TAGS[id];
  const right = i % 2 === 1;
  const tilt = (right ? -1 : 1) * (13 + ((i * 7) % 4) * 4);
  const el = h('span', 'tag' + (right ? ' tag--right' : '') + (id === 'absolute' ? ' tag--gold' : ''), {
    tabindex: 0, role: 'img', 'aria-label': `${tagText(id).name}: ${tagText(id).desc}`, 'data-tag': id,
    style: `--tp: ${t.paper}; --ti: ${t.ink}; --tilt: ${tilt}deg; --sway-ms: ${2600 + ((i * 370) % 900)}ms; --sway-delay: ${-((i * 530) % 1700)}ms`,
  }, h('span', 'tag-face', null, pictogram(id)), h('span', 'tag-pin'));
  return el;
}
