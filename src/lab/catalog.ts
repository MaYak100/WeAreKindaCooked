import { BOSS_TEXT } from '../config/bossText';
import { bossAvatar } from '../ui/avatar';
import { QUALITY, SECTIONS, type Item } from './items';
import { thumb, thumbBatch, thumbHold } from './thumb';

/** What a card says about the marks of its entry. */
export interface Badge {
  difficulty: number; quality: number; note: boolean;
  /** No marks where the lab stands now (mode, tier, size), but there are some elsewhere. */ other: boolean;
}
/** What the catalogue needs from the lab. */
export interface CatalogHost {
  items: Item[];
  current(): number;
  badge(i: number): Badge;
  /** Where the lab stands now, in words: the cards show the marks made there. */ slot(): string;
  pick(i: number): void;
  /** Opened or closed: the game stands still while the catalogue is on the screen. */ shown(open: boolean): void;
}
type Filter = 'all' | 'open' | 'note';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
/** A button that leaves the focus where it is: in the search field. */
const btn = (cls: string, fn: () => void) => {
  const b = el('button', cls);
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', fn);
  return b;
};
const rated = (m: Badge) => !!m.difficulty && !!m.quality;

/**
 * The menu of the lab: every entry on one screen instead of a drop-down list. Pages on the left (fights, shared attacks, boss by boss),
 * cards with a picture for whatever is not a variation, variations as a dense list under them. Search goes over all pages.
 */
export class Catalog {
  isOpen = false;
  private root = el('div', 'cat');
  private nav = el('nav', 'cat-nav');
  private main = el('div', 'cat-main');
  private search = el('input', 'cat-search');
  private where = el('span', 'cat-where');
  private chips: HTMLButtonElement[] = [];
  private section = 'shared';
  private filter: Filter = 'all';

  constructor(private h: CatalogHost) {
    const head = el('div', 'cat-head'), x = btn('cat-x', () => this.close());
    x.textContent = 'Закрыть  Esc';
    this.search.type = 'search';
    this.search.placeholder = 'Поиск по всем страницам: название, модуль, идея';
    this.search.addEventListener('input', () => this.paintMain());
    this.search.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.main.querySelector<HTMLButtonElement>('.cat-card, .cat-chip')?.click(); });
    const filters = el('div', 'cat-filters');
    for (const [f, t] of [['all', 'Все'], ['open', 'Без оценки'], ['note', 'С заметкой']] as const) {
      const b = btn('', () => { this.filter = f; this.paint(); });
      b.textContent = t;
      this.chips.push(b); filters.append(b);
    }
    head.append(this.search, filters, this.where, x);
    const body = el('div', 'cat-body');
    body.append(this.nav, this.main);
    this.root.append(head, body);
    this.root.hidden = true;
    this.root.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); this.close(); } });
    document.body.append(this.root);
  }

  toggle() { if (this.isOpen) this.close(); else this.open(); }
  open() {
    if (this.isOpen) return;
    this.isOpen = true;
    this.section = this.h.items[this.h.current()].section;
    this.search.value = '';
    this.root.hidden = false;
    this.h.shown(true);
    thumbHold(false);
    this.paint();
    this.search.focus();
    this.main.querySelector('.is-cur')?.scrollIntoView({ block: 'center' });
  }
  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.root.hidden = true;
    thumbHold(true);
    this.search.blur();
    this.h.shown(false);
  }
  /** Marks have changed while it was open. */
  refresh() { if (this.isOpen) this.paint(); }
  destroy() { thumbHold(true); this.root.remove(); }

  private paint() {
    this.chips.forEach((b, i) => b.classList.toggle('is-on', (['all', 'open', 'note'] as const)[i] === this.filter));
    this.where.textContent = `Оценки на карточках: ${this.h.slot()}`;
    this.nav.replaceChildren(...SECTIONS.map((s) => {
      const b = btn(s.key === this.section ? 'is-on' : '', () => { this.section = s.key; this.search.value = ''; this.paint(); this.main.scrollTop = 0; });
      const mine = this.h.items.map((it, i) => (it.section === s.key && it.cat !== 'fight' ? i : -1)).filter((i) => i >= 0), open = mine.filter((i) => !rated(this.h.badge(i))).length;
      if (s.boss) b.append(bossAvatar(s.boss, 28));
      b.append(el('span', 'cat-nav-name', s.name));
      if (mine.length) { const n = el('span', 'cat-nav-n', open ? `${mine.length - open} из ${mine.length}` : 'все'); n.title = 'Оценено из всех атак страницы'; b.append(n); }
      return b;
    }));
    this.paintMain();
  }

  /** The entries of the catalogue that pass the filter; fights are always there. */
  private pass(i: number) {
    const it = this.h.items[i];
    if (it.cat === 'fight' || this.filter === 'all') return true;
    const m = this.h.badge(i);
    return this.filter === 'open' ? !rated(m) : m.note;
  }

  private paintMain() {
    thumbBatch();
    const q = this.search.value.trim().toLowerCase(), items = this.h.items, out: HTMLElement[] = [];
    const all = items.map((_, i) => i).filter((i) => this.pass(i));
    const block = (title: string, list: number[], dense = false) => {
      if (!list.length) return;
      const box = el('div', dense ? 'cat-chips' : 'cat-grid');
      box.append(...list.map((i) => (dense ? this.chip(i) : this.card(i))));
      out.push(el('h3', '', `${title}  ${list.length}`), box);
    };
    if (q) {
      const hit = all.filter((i) => { const it = items[i], m = it.variants[0].move; return (it.cat === 'fight' ? it.name : `${it.name} ${it.kind} ${'mod' in m ? m.mod : m.meta} ${it.group}`).toLowerCase().includes(q); });
      for (const s of SECTIONS) {
        const mine = hit.filter((i) => items[i].section === s.key);
        block(s.name, mine.filter((i) => items[i].cat !== 'variant'));
        block(`${s.name}: вариации`, mine.filter((i) => items[i].cat === 'variant'), true);
      }
    } else {
      const s = SECTIONS.find((x) => x.key === this.section)!, mine = all.filter((i) => items[i].section === s.key);
      if (s.key === 'fights') block('Весь бой с боссом, как в игре', mine);
      else {
        const fight = s.boss ? all.filter((i) => items[i].cat === 'fight' && items[i].variants[0].boss === s.boss) : [];
        block(s.boss ? 'Бой и свои атаки в игре' : 'В игре', [...fight, ...mine.filter((i) => items[i].cat === 'game')]);
        block('Новые кандидаты', mine.filter((i) => items[i].cat === 'new'));
        const vars = mine.filter((i) => items[i].cat === 'variant');
        // Families of variations keep their own headings (the directions of the shared attacks).
        for (const g of new Set(vars.map((i) => items[i].group))) block(s.boss ? 'Вариации' : g, vars.filter((i) => items[i].group === g), true);
      }
    }
    if (!out.length) out.push(el('p', 'cat-empty', q ? 'Ничего не найдено.' : 'Под этот фильтр на странице ничего не подходит.'));
    this.main.replaceChildren(...out);
  }

  private marks(i: number) {
    const m = this.h.badge(i), s = el('span', 'cat-marks');
    if (m.difficulty) s.append(el('b', `cat-d cat-d${m.difficulty}`, String(m.difficulty)));
    if (m.quality) s.append(el('i', `cat-q cat-q${m.quality}`, QUALITY[m.quality - 1]));
    if (!m.difficulty && !m.quality && m.other) { const o = el('i', 'cat-other', 'есть в других'); o.title = 'Оценки есть в другом режиме, тире или размере'; s.append(o); }
    if (m.note) { const n = el('i', 'cat-note', 'заметка'); s.append(n); }
    return s;
  }
  private pick(i: number) { this.close(); this.h.pick(i); }

  private card(i: number) {
    const it = this.h.items[i], { boss, move } = it.variants[0], b = btn(`cat-card${i === this.h.current() ? ' is-cur' : ''}${it.cat === 'fight' ? ' cat-fight' : ''}`, () => this.pick(i));
    const pic = el('span', 'cat-pic'), foot = el('span', 'cat-foot');
    pic.append(it.cat === 'fight' ? bossAvatar(boss, 96) : thumb(it.id, boss, move, it.phase));
    foot.append(el('span', 'cat-line', it.section === 'fights' || it.cat !== 'fight' ? it.line : 'весь бой'), this.marks(i));
    b.title = it.cat === 'fight' ? `Весь бой с ${BOSS_TEXT[boss].name}, как в игре` : it.kind;
    b.append(pic, el('span', 'cat-name', it.name), foot);
    return b;
  }
  private chip(i: number) {
    const it = this.h.items[i], b = btn(`cat-chip${i === this.h.current() ? ' is-cur' : ''}`, () => this.pick(i));
    b.title = it.kind;
    b.append(el('span', 'cat-name', it.name), this.marks(i));
    return b;
  }
}
