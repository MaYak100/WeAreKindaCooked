import type { UiCallbacks, UpgradeCard } from './api';
import { T } from '../text';
import { h, txt } from './dom';
import { rand, reduced } from './motion';
import { Slip, slip, slipsIn, type Paper } from './slip';

const PASSIVE_PAPERS: Paper[] = ['yellow', 'sky', 'mint', 'white'];
const ABILITY_PAPERS: Paper[] = ['ink', 'lilac'];

export function createUpgrades(layer: HTMLElement, cb: UiCallbacks) {
  let root: HTMLElement | null = null;
  let cards: Slip[] = [];
  let ids = '';
  let sel = -1;
  let picked = -1;
  let status: { picked: number; total: number } | null = null;
  let note: Slip | null = null;
  let noteText: HTMLElement | null = null;
  let timerEl: HTMLElement | null = null;
  let head: Slip | null = null;

  const onKey = (e: KeyboardEvent) => {
    if (!root || picked >= 0) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    const n = ['1', '2', '3', '4'].indexOf(e.key);
    if (n >= 0 && n < cards.length) { e.preventDefault(); pick(n); }
  };

  function setSel(i: number) {
    if (i === sel) return;
    if (sel >= 0) cards[sel]?.setHot(false);
    sel = i;
    if (sel >= 0) cards[sel]?.setHot(true);
  }

  function pick(i: number) {
    if (picked >= 0 || !root || i < 0 || i >= cards.length) return;
    picked = i;
    root.classList.add('is-picked');
    cb.onPick(i);
    cards.forEach((c, j) => {
      if (j === i) return;
      if ((j + i) % 2) c.tear(60 + j * 70, false); else c.flick({ x: (j < i ? -1 : 1) * rand(300, 460), y: rand(80, 220) }, 60 + j * 70, false);
    });
    const chosen = cards[i];
    chosen.setHot(false);
    chosen.root.classList.add('is-chosen');
    chosen.bump(0.35);
    setTimeout(() => chosen.flyOff(), reduced() ? 300 : 650);
    if (timerEl) timerEl.classList.add('is-done');
    head?.flick({ x: rand(-80, 80), y: -rand(160, 260) }, 0, false);
    setTimeout(showNote, reduced() ? 400 : 1000);
  }

  function showNote() {
    if (!root || picked < 0 || note) return;
    if (!status || status.picked >= status.total) return;
    note = slip({ paper: 'white', tilt: rand(-2, 2), cls: 'upg-wait', cut: 7 });
    noteText = h('span');
    note.face.append(noteText);
    root.append(note.root);
    renderStatus();
    note.slap(0, { from: 1.3 });
  }

  function renderStatus() {
    if (noteText && status) txt(noteText, T().waitFriends(status.picked, status.total));
  }

  function build(list: UpgradeCard[], seconds: number) {
    hide();
    root = h('div', 'upgrades');
    picked = -1;
    sel = -1;
    note = null;
    noteText = null;
    const row = h('div', 'upg-cards');
    let passive = 0, ability = 0;
    cards = list.map((c, i) => {
      const ability_ = c.tag.toUpperCase() === 'ABILITY';
      const paper: Paper = ability_
        ? ABILITY_PAPERS[ability++ % ABILITY_PAPERS.length] : PASSIVE_PAPERS[passive++ % PASSIVE_PAPERS.length];
      const s = new Slip({ tag: 'button', paper, cls: 'upg-card', cut: 12, maxTilt: 3,
        attrs: { 'aria-label': `${i + 1}: ${c.name}. ${c.desc}` } });
      s.face.append(
        h('span', 'upg-top', null, h('kbd', 'key', null, String(i + 1)), h('span', 'upg-tag', null, ability_ ? T().abilityTag : T().passive)),
        h('span', 'upg-glyph', null, c.glyph),
        h('span', 'upg-name', null, c.name),
        h('span', 'upg-desc', null, c.desc),
      );
      s.root.addEventListener('click', () => pick(i));
      s.root.addEventListener('pointerenter', () => { if (sel !== i && sel >= 0) { cards[sel].setHot(false); sel = -1; } });
      row.append(s.root);
      return s;
    });
    head = slip({ paper: 'white', tilt: -2, cls: 'upg-head', cut: 7 });
    head.face.textContent = T().pickOne;
    timerEl = h('div', 'upg-timer', { 'aria-hidden': 'true' }, h('span', 'upg-timer-fill'));
    timerEl.style.setProperty('--secs', `${Math.max(0.1, seconds)}s`);
    root.append(head.root, row, timerEl);
    layer.append(root);
    head.slap(0, { from: 1.3 });
    cards.forEach((c, i) => c.slap(140 + i * 170));
    window.addEventListener('keydown', onKey);
  }

  function hide() {
    window.removeEventListener('keydown', onKey);
    if (!root) return;
    const r = root;
    root = null;
    ids = '';
    r.querySelectorAll<HTMLElement>('.upg-timer').forEach((t) => t.classList.add('is-done'));
    r.animate([{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 500, fill: 'forwards' });
    slipsIn(r).forEach((c, i) => c.flick(undefined, i * 40, false));
    r.style.pointerEvents = 'none';
    setTimeout(() => r.remove(), 520);
    cards = [];
  }

  return {
    show(list: UpgradeCard[], seconds: number) {
      const key = list.map((c) => c.id).join('|');
      if (root && key === ids) return;
      build(list, seconds);
      ids = key;
    },
    nav(dir: -1 | 0 | 1) {
      if (!root || picked >= 0 || !cards.length) return;
      if (dir === 0) {
        if (sel < 0) setSel(Math.floor(cards.length / 2)); else pick(sel);
        return;
      }
      if (sel < 0) setSel(dir > 0 ? 0 : cards.length - 1);
      else setSel((sel + dir + cards.length) % cards.length);
    },
    status(p: number, total: number) {
      status = { picked: p, total };
      if (note && p >= total) { note.flick(); note = null; noteText = null; return; }
      renderStatus();
      if (!note && picked >= 0) showNote();
    },
    hide,
  };
}
