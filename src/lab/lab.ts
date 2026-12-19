import './lab.css';
import { BOSSES, BOSS_IDS, type Unique } from '../config/bosses';
import { BOSS_TEXT } from '../config/bossText';
import { Live } from '../attacks';
import { ARENA, DIFFICULTY, SIZES, type Size, type Window } from '../config/game';
import { freeOf, moduleDef, sizesOf } from '../config/modules';
import { DRAFTS } from '../config/drafts';
import { OUTSIDE } from '../sim/client';
import { moveName } from '../sim/director';
import type { BossId } from '../core/types';
import type { Session } from '../app/session';
import { reserved, type GameScene } from '../render/scene';

/** One thing to rate. A shared attack is one item, however many bosses throw it; `variants` are their versions of it. */
interface Item { id: string; name: string; group: string; kind: string; phase: number; variants: { boss: BossId; move: Unique }[] }
type Mode = 'solo' | 'layered';
/** One verdict: how an attack played in one mode, at one tier, in one size. */
interface Mark {
  /** 1 too easy .. 5 impossible; 0 = not rated. */ difficulty: number;
  /** 1 redesign .. 4 excellent; 0 = not rated. */ quality: number;
  /** Hits and HP lost to this attack, and HP lost to everything else. */ hits: number; damage: number; damageOther: number;
  outsideSec: number; seconds: number;
  /** Attacks that overlapped with it, and how often. */ with?: Record<string, number>;
  /** Whose version of a shared attack it was. */ boss: string;
  /** Where the window dial stood, in a fight. */ window?: Window;
  knobs: unknown; at: string;
}
/** What ends up in feedback/attacks.json. Marks are kept per mode, tier and size: "solo-1-normal", "layered-4-back". */
interface Entry {
  attack: string; kind: string; module: string; note: string; at: string; marks: Record<string, Mark>;
  /** Sizes the attack should come in, when that differs from the config. */ sizes?: Size[];
  /** Seconds cut from its end when its time in the budget is counted, when that differs from the config. */ free?: number;
  /** Only in the entry WINDOW: the window dial by tier, where it differs from the config. */ windows?: Record<string, Window>;
  /** What the copy button has already given away, line by line. */ sent?: Record<string, string>;
}
/** The entry that holds the dials. It is not an attack and has no marks. */
const WINDOW = 'window';
/** Marks made before the copy button kept track: they are all in feedback/history.md. */
const IN_HISTORY = '2026-12-17T16:00:00Z';

const LEVELS = ['слишком легко', 'легко', 'в самый раз', 'тяжело', 'непроходимо'];
const QUALITY = ['редизайн', 'слабо', 'хорошо', 'отлично'];
const QUALITY_KEYS = ['KeyZ', 'KeyX', 'KeyC', 'KeyV'];
const SIZE_NAMES: Record<Size, string> = { back: 'Фон', normal: 'Обычная', heavy: 'Тяжёлая' };
const TIERS = [1, 4, 8, 12];
const WIDTH = 340;
const KEY = 'wakc-lab';
const MAX = Math.max(...DIFFICULTY.budgets.map((q) => q.max));
const signed = (v: number, n = 1) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(n)}`;
const windowText = (w: Window) => `×${w.mul.toFixed(2)} ${signed(w.shift)} с`;

/** Everything worth copying about one entry, by key, so that the button can tell what is new. */
function lines(d: Entry): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, m] of Object.entries(d.marks)) if (m.difficulty || m.quality) {
    out[k] = `${k}: сложность ${m.difficulty ? `${m.difficulty} ${LEVELS[m.difficulty - 1]}` : 'нет'}, атака ${QUALITY[m.quality - 1] ?? 'без оценки'}, ударов ${m.hits} за ${m.seconds} с${m.window ? `, окно ${windowText(m.window)}` : ''}`;
  }
  if (d.sizes) out.sizes = `размеры: ${d.sizes.map((z) => SIZE_NAMES[z]).join(', ')}`;
  if (d.free !== undefined) out.free = `поправка окна: ${signed(-d.free)} с`;
  for (const [t, w] of Object.entries(d.windows ?? {})) out[`тир ${t}`] = `тир ${t}: окно ${windowText(w)} (в игре ${windowText(DIFFICULTY.window(Number(t)))})`;
  if (d.note) out.note = d.note;
  return out;
}

/** Candidates only (/?lab=1&drafts=1): every one is an item of its own, grouped by boss. */
function draftItems(): Item[] {
  return DRAFTS.map((d) => ({ id: `draft/${d.boss}/${d.id}`, name: d.name, group: d.group ?? `${BOSS_TEXT[d.boss].name}: ${d.kind === 'new' ? 'новые' : 'вариации'}`, kind: `${d.cls}. ${d.idea}`, phase: 0, variants: [{ boss: d.boss, move: d.move }] }));
}

function buildItems(): Item[] {
  const shared = new Map<string, Item>(), own: Item[] = [];
  for (const boss of BOSS_IDS) {
    for (const move of BOSSES[boss].shared) {
      let it = shared.get(move.mod);
      if (!it) { it = { id: `shared/${move.mod}`, name: moveName({ mod: move.mod }), group: 'Общие', kind: '', phase: 0, variants: [] }; shared.set(move.mod, it); }
      it.variants.push({ boss, move });
    }
    BOSSES[boss].uniques.forEach((move, i) => {
      const name = BOSS_TEXT[boss].uniques[i];
      own.push({ id: `${boss}/${name}`, name, group: BOSS_TEXT[boss].name, kind: `уникальная, фаза ${i + 1}`, phase: i, variants: [{ boss, move }] });
    });
  }
  for (const it of shared.values()) it.kind = `общая, боссов: ${it.variants.length}`;
  return [...shared.values(), ...own];
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

export function labButton(open: () => void) {
  const b = el('button', 'lab-open', 'Attack lab');
  b.title = 'Все атаки всех боссов по очереди, с оценкой и заметками';
  b.addEventListener('click', open);
  document.body.append(b);
  return b;
}

export class Lab {
  tier = 1;
  private items: Item[];
  private i = 0;
  private mode: Mode = 'solo';
  private size: Size = 'normal';
  /** Which boss's version of a shared attack plays. */
  private v = 0;
  private phase = 0;
  private phases: HTMLButtonElement[] = [];
  private phaseRow!: HTMLElement;
  /** Release time of the budget for the attack on the screen, seconds before its end. */
  private free = 0;
  private freeText = el('span', 'lab-label');
  /** The window dial of the tier on the screen. */
  private window: Window = DIFFICULTY.window(1);
  private mulText = el('span', 'lab-label');
  private shiftText = el('span', 'lab-label');
  private windowNote = el('p', 'lab-sub');
  /** Seconds without a single live danger, and with more on the screen than the budget allows. */
  private calm = 0;
  private over = 0;
  private signal = el('div', 'lab-signal', 'бюджет свободен');
  private freed = 0;
  private dur = 0;
  private version!: HTMLButtonElement;
  private sizeBtns: HTMLButtonElement[] = [];
  private sizeBoxes: HTMLInputElement[] = [];
  private data: Record<string, Entry> = {};
  private root = el('aside', 'lab');
  private note = el('textarea', 'lab-note');
  private title = el('h2');
  private sub = el('p', 'lab-sub');
  private stats = el('p', 'lab-stats');
  private state = el('p', 'lab-state');
  private count = el('span', 'lab-count');
  private list = el('select', 'lab-list');
  private rate: HTMLButtonElement[] = [];
  private quality: HTMLButtonElement[] = [];
  private tiers: HTMLButtonElement[] = [];
  private modes: HTMLButtonElement[] = [];
  private meter = el('div', 'lab-meter');
  private live = { hits: 0, damage: 0, damageOther: 0 };
  private met = new Map<number, string>();
  private time = 0;
  private outside = 0;
  private saveTimer = 0;

  constructor(private s: Session, private scene: GameScene, private ping: () => void, private close: () => void, drafts = false) {
    this.items = drafts ? draftItems() : buildItems();
    try { this.take(JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* a broken store starts empty */ }
    this.build();
    reserved.right = WIDTH;
    scene.relayout();
    addEventListener('keydown', this.onKey);
    s.client.immortal = true;
    s.client.onDamage = (src, amount) => {
      if (src === OUTSIDE) return; // has its own counter
      const own = s.host!.labInfo().own(src);
      if (own) this.live.damage += amount; else this.live.damageOther += amount;
      if (own && amount > 5) this.live.hits++;
    };
  }

  start() {
    this.go(this.firstOpen(0));
    // Notes from the file win over an empty browser (another browser, cleared storage); the newer one wins otherwise.
    fetch('/__lab').then((r) => (r.ok ? r.json() : {})).then((f: Record<string, Entry>) => {
      this.take(f);
      this.go(this.firstOpen(0));
      // Whatever was written while the dev server was down reaches the file now.
      if (Object.keys(this.data).length) { this.saveTimer = 1; this.flush(); }
    }).catch(() => { /* not the dev server: the browser keeps the notes */ });
  }

  /** Adds stored entries; of two versions of one the newer stays. */
  private take(from: Record<string, Entry>) {
    for (const [k, d] of Object.entries(from)) {
      if (!d.marks || (this.data[k] && d.at <= this.data[k].at)) continue; // no marks: an older format
      if (!d.sent && d.at < IN_HISTORY) d.sent = lines(d);
      this.data[k] = d;
    }
  }

  private build() {
    const btn = (text: string, cls: string, fn: () => void) => {
      const b = el('button', cls, text);
      // Keep the focus in the game: Space must drift, not press the last button.
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', fn);
      return b;
    };
    const head = el('div', 'lab-row lab-head');
    head.append(el('strong', '', 'Разбор атак'), this.count, btn('Выйти', 'lab-x', () => this.close()));
    this.list.addEventListener('change', () => { this.go(Number(this.list.value)); this.list.blur(); });
    this.fillList();

    const modes = el('div', 'lab-row lab-modes');
    for (const [m, t, hint] of [['solo', 'Отдельно', 'Только эта атака, по кругу'], ['layered', 'Как в бою', 'Настоящий бой этого тира с первой фазы: босс теряет HP, а эту атаку в выбранном размере держит всегда']] as const) {
      const b = btn(t, '', () => this.setMode(m));
      b.title = hint;
      this.modes.push(b); modes.append(b);
    }
    const tiers = el('div', 'lab-row');
    tiers.append(el('span', 'lab-label', 'Сложность как на тире'));
    for (const t of TIERS) { const b = btn(String(t), 'lab-tier', () => { this.tier = t; this.fillList(); this.go(this.i); }); this.tiers.push(b); tiers.append(b); }

    this.phaseRow = el('div', 'lab-row');
    this.phaseRow.append(el('span', 'lab-label', 'Фаза босса'));
    for (const i of [0, 1, 2]) { const b = btn(String(i + 1), 'lab-phase', () => { this.phase = i; this.go(this.i, this.v); }); b.title = 'Начать бой с этой фазы'; this.phases.push(b); this.phaseRow.append(b); }

    // The dials of density: one pair for the whole tier, and a correction for this attack alone.
    const dial = (text: HTMLElement, hint: string, less: () => void, more: () => void, a = '−', b = '+') => {
      const row = el('div', 'lab-row lab-dial');
      row.title = hint;
      row.append(text, btn(a, 'lab-free', less), btn(b, 'lab-free', more));
      return row;
    };
    const dials = el('div', 'lab-dials');
    const head2 = el('div', 'lab-row');
    head2.append(el('span', 'lab-label', 'Окно бюджета тира'), btn('как в игре', 'lab-free', () => this.setWindow(DIFFICULTY.window(this.tier))));
    dials.append(head2,
      dial(this.shiftText, 'Секунды поверх длины атаки. Плюс: отдых после неё, минус: следующая начнётся раньше, сверх бюджета', () => this.turn('shift', -0.2), () => this.turn('shift', 0.2)),
      dial(this.mulText, 'Во сколько раз окно длиннее самой атаки', () => this.turn('mul', -0.05), () => this.turn('mul', 0.05)),
      dial(this.freeText, 'Поправка только для этой атаки: если её конец пустой или, наоборот, после неё нужен отдых', () => this.setFree(this.free + 0.2), () => this.setFree(this.free - 0.2)),
      this.windowNote);
    this.signal.hidden = true;
    document.body.append(this.signal);

    this.version = btn('', 'lab-version', () => this.nextVersion());
    this.version.title = 'У каждого босса общая атака настроена по-своему';

    const sizes = el('div', 'lab-sizes');
    for (const z of SIZES) {
      const b = btn(SIZE_NAMES[z], '', () => this.setSize(z)), box = el('input'), wrap = el('label', '', 'в игру');
      box.type = 'checkbox';
      wrap.addEventListener('mousedown', (e) => e.preventDefault());
      box.addEventListener('change', () => { this.saveSizes(); box.blur(); });
      wrap.prepend(box);
      const cell = el('div'); cell.append(b, wrap);
      this.sizeBtns.push(b); this.sizeBoxes.push(box); sizes.append(cell);
    }

    const rate = el('div', 'lab-rate');
    LEVELS.forEach((t, i) => { const b = btn('', 'lab-level', () => this.setMark('difficulty', i + 1)); b.append(el('b', '', String(i + 1)), el('span', '', t)); this.rate.push(b); rate.append(b); });

    const quality = el('div', 'lab-quality');
    QUALITY.forEach((t, i) => { const b = btn('', '', () => this.setMark('quality', i + 1)); b.append(el('b', '', 'ZXCV'[i]), el('span', '', t)); this.quality.push(b); quality.append(b); });

    this.note.placeholder = 'Что не так, что понравилось, что поменять...';
    this.note.addEventListener('focus', () => { this.s.paused = true; this.root.classList.add('is-paused'); });
    this.note.addEventListener('blur', () => { this.s.paused = false; this.root.classList.remove('is-paused'); });
    this.note.addEventListener('input', () => this.save());
    this.note.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.note.blur();
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { this.note.blur(); this.step(1); }
    });

    const nav = el('div', 'lab-row lab-nav');
    nav.append(btn('Назад', '', () => this.step(-1)), btn('Заново', '', () => this.go(this.i)), btn('Дальше', 'lab-next', () => this.step(1)));
    const out = el('div', 'lab-row');
    out.append(btn('К неоценённой', '', () => this.go(this.firstOpen(this.i + 1))), btn('Скопировать новое', 'lab-copy', () => this.copy()));
    const help = el('p', 'lab-help', '1-5: сложность. Z X C V: качество. L: отдельно или как в бою. T: размер. B: версия другого босса. Минус и равно: сдвиг окна. 9 и 0: множитель окна. Запятая и точка: поправка этой атаки. [ и ]: назад и дальше. N: заметка, игра встаёт на паузу. Ctrl+Enter: сохранить и дальше. R: заново. Оценки хранятся отдельно для каждого режима, тира и размера, заметка общая. Галочка «в игру»: в каких размерах босс может брать эту атаку. Крутилки окна свои на каждом тире и работают в режиме «Как в бою». «Скопировать новое» берёт всё, что изменилось с прошлого копирования.');
    this.root.append(head, this.list, this.title, this.sub, this.version, modes, tiers, this.phaseRow, sizes, this.meter, dials, this.stats, el('p', 'lab-cap', 'Сложность'), rate, el('p', 'lab-cap', 'Сама атака'), quality, this.note, this.state, nav, out, help);
    document.body.append(this.root);
  }

  private fillList() {
    const keep = this.list.value;
    this.list.replaceChildren();
    for (const group of new Set(this.items.map((it) => it.group))) {
      const g = el('optgroup');
      g.label = group;
      this.items.forEach((it, i) => {
        if (it.group !== group) return;
        const d = this.mark(i), o = el('option', '', `${d?.difficulty || d?.quality ? `${d.difficulty || '?'} ${QUALITY[d.quality - 1] ?? '?'}:  ` : this.data[it.id]?.note ? '+  ' : '·  '}${it.name}`);
        o.value = String(i);
        g.append(o);
      });
      this.list.append(g);
    }
    this.list.value = keep || '0';
  }

  private onKey = (e: KeyboardEvent) => {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName)) return;
    if (/^Digit[1-5]$/.test(e.code)) this.setMark('difficulty', Number(e.code[5]));
    else if (QUALITY_KEYS.includes(e.code)) this.setMark('quality', QUALITY_KEYS.indexOf(e.code) + 1);
    else if (e.code === 'KeyL') this.setMode(this.mode === 'solo' ? 'layered' : 'solo');
    else if (e.code === 'KeyT') this.setSize(SIZES[(SIZES.indexOf(this.size) + 1) % SIZES.length]);
    else if (e.code === 'Comma') this.setFree(this.free + 0.2);
    else if (e.code === 'Period') this.setFree(this.free - 0.2);
    else if (e.code === 'Minus') this.turn('shift', -0.2);
    else if (e.code === 'Equal') this.turn('shift', 0.2);
    else if (e.code === 'Digit9') this.turn('mul', -0.05);
    else if (e.code === 'Digit0') this.turn('mul', 0.05);
    else if (e.code === 'KeyB') this.nextVersion();
    else if (e.code === 'BracketLeft') this.step(-1);
    else if (e.code === 'BracketRight') this.step(1);
    else if (e.code === 'KeyR') this.go(this.i);
    else if (e.code === 'KeyN') { e.preventDefault(); this.note.focus(); }
  };

  private mark(i: number): Mark | undefined { return this.data[this.items[i].id]?.marks[this.slot]; }
  private get slot() { return `${this.mode}-${this.tier}-${this.size}`; }
  private get played() { const q = this.items[this.i].variants; return q[this.v % q.length]; }
  private done(i: number) { const m = this.mark(i); return !!m?.difficulty && !!m.quality; }
  private setMode(m: Mode) { if (m === this.mode) return; this.mode = m; this.fillList(); this.go(this.i); }

  private setSize(z: Size) { if (z === this.size) return; this.size = z; this.fillList(); this.go(this.i, this.v); }
  private nextVersion() { this.go(this.i, (this.v + 1) % this.items[this.i].variants.length); }
  private configFree(it: Item) { const m = it.variants[0].move; return 'meta' in m ? DIFFICULTY.free : freeOf(it.group === 'Общие' ? { mod: m.mod } : m); }
  private setFree(v: number) {
    this.free = Math.round(Math.max(-1, Math.min(8, v)) * 10) / 10;
    this.s.host?.labFree(this.free);
    this.save();
    const it = this.items[this.i];
    if (this.free === this.configFree(it)) delete this.data[it.id].free; else this.data[it.id].free = this.free;
    localStorage.setItem(KEY, JSON.stringify(this.data));
    this.paintFree();
  }
  private paintFree() {
    this.freeText.textContent = `Только эта атака ${signed(-this.free)} с`;
    this.shiftText.textContent = `Сдвиг ${signed(this.window.shift)} с`;
    this.mulText.textContent = `Множитель ×${this.window.mul.toFixed(2)}`;
    const move = this.played.move, steady = 'mod' in move && !!moduleDef(move.mod).steady;
    const holds = DIFFICULTY.holds(Math.max(0.2, this.dur - this.free), this.window, steady), gap = holds - this.dur;
    this.windowNote.textContent = !this.dur ? 'Ждём атаку...' : `На экране ${this.dur.toFixed(1)} с, бюджет занят ${holds.toFixed(1)} с${steady ? ' (ровная зона: множитель меньше 1 не действует)' : ''}: ${Math.abs(gap) < 0.05 ? 'встык' : gap > 0 ? `отдых ${gap.toFixed(1)} с` : `наслоение ${(-gap).toFixed(1)} с`}`;
  }
  private turn(k: keyof Window, d: number) {
    const [lo, hi] = k === 'mul' ? [DIFFICULTY.windowMin, 2] : [-5, 5];
    this.setWindow({ ...this.window, [k]: Math.round(Math.max(lo, Math.min(hi, this.window[k] + d)) * 100) / 100 });
  }
  /** Turns the dial of this tier. Alone an attack has nothing to overlap with, so this always shows the fight. */
  private setWindow(w: Window) {
    this.window = w;
    const g = DIFFICULTY.window(this.tier), old = this.data[WINDOW], windows = { ...old?.windows };
    if (w.mul === g.mul && w.shift === g.shift) delete windows[this.tier]; else windows[this.tier] = w;
    this.data[WINDOW] = { ...old, attack: 'Окно бюджета', kind: '', module: 'DIFFICULTY.window', note: '', marks: {}, at: new Date().toISOString(), windows };
    this.store();
    // The shares are measured for one position of the dial.
    this.time = this.calm = this.over = this.outside = 0;
    this.live = { hits: 0, damage: 0, damageOther: 0 };
    if (this.mode === 'solo') this.setMode('layered'); else { this.s.host?.labWindow(w); this.paintFree(); }
  }
  private configSizes(it: Item): Size[] { const m = it.variants[0].move; return 'meta' in m ? ['normal'] : sizesOf(it.group === 'Общие' ? { mod: m.mod } : m); }
  private saveSizes() {
    this.save();
    const it = this.items[this.i], want = SIZES.filter((_, i) => this.sizeBoxes[i].checked), same = want.join() === this.configSizes(it).join();
    if (same) delete this.data[it.id].sizes; else this.data[it.id].sizes = want;
    localStorage.setItem(KEY, JSON.stringify(this.data));
  }

  private firstOpen(from: number) {
    const n = this.items.length;
    for (let k = 0; k < n; k++) { const i = (from + k) % n; if (!this.done(i)) return i; }
    return Math.min(from, n - 1);
  }
  private step(d: number) { this.go((this.i + d + this.items.length) % this.items.length); }

  private go(i: number, version = i === this.i ? this.v : 0) {
    this.flush();
    this.i = i;
    this.v = version;
    const it = this.items[i], d = this.data[it.id], { boss, move } = this.played;
    this.live = { hits: 0, damage: 0, damageOther: 0 };
    this.met.clear();
    this.time = this.outside = this.calm = this.over = 0;
    const c = this.s.client;
    c.hp = c.stats.maxHp;
    this.free = d?.free ?? this.configFree(it);
    this.dur = this.freed = 0;
    this.window = this.data[WINDOW]?.windows?.[this.tier] ?? DIFFICULTY.window(this.tier);
    const h = this.s.host;
    if (h) {
      h.tier = this.tier;
      h.labPlay({ id: boss, move, size: this.size, intensity: DIFFICULTY.intensity(this.tier, it.phase), fight: this.mode === 'layered', phase: this.mode === 'layered' ? this.phase : 0 }, this.s.clock.now());
      h.labFree(this.free);
      if (this.mode === 'layered') h.labWindow(this.window);
    }
    this.phaseRow.hidden = this.mode === 'solo';
    this.signal.hidden = true;
    this.paintFree();
    this.title.textContent = it.name;
    this.sub.textContent = it.group === 'Общие' ? it.kind : `${it.group}, ${it.kind}`;
    this.version.hidden = it.variants.length < 2;
    this.version.textContent = `Версия: ${BOSS_TEXT[boss].name} (${this.v + 1} из ${it.variants.length})`;
    const use = d?.sizes ?? this.configSizes(it);
    this.sizeBoxes.forEach((b, k) => { b.checked = use.includes(SIZES[k]); b.disabled = 'meta' in move; });
    this.note.value = d?.note ?? '';
    this.list.value = String(i);
    this.state.textContent = '';
    this.paint();
  }
  private paint() {
    const d = this.mark(this.i);
    this.rate.forEach((b, i) => b.classList.toggle('is-on', d?.difficulty === i + 1));
    this.quality.forEach((b, i) => b.classList.toggle('is-on', d?.quality === i + 1));
    this.modes.forEach((b, i) => b.classList.toggle('is-on', (i === 1) === (this.mode === 'layered')));
    this.sizeBtns.forEach((b, i) => b.classList.toggle('is-on', SIZES[i] === this.size));
    this.tiers.forEach((b, i) => b.classList.toggle('is-on', TIERS[i] === this.tier));
    this.count.textContent = `${this.items.filter((_, i) => this.done(i)).length} из ${this.items.length}`;
  }

  /** The same button again takes the mark back. */
  private setMark(k: 'difficulty' | 'quality', n: number) {
    this.save({ [k]: this.mark(this.i)?.[k] === n ? 0 : n });
    this.fillList();
    this.list.value = String(this.i);
  }

  private save(verdict?: Partial<Pick<Mark, 'difficulty' | 'quality'>>) {
    const it = this.items[this.i], { boss, move } = this.played, old = this.data[it.id], at = new Date().toISOString(), r = Math.round;
    const module = 'mod' in move ? move.mod : move.meta, marks = { ...old?.marks };
    if (verdict) {
      const was = this.mark(this.i), seen: Record<string, number> = {};
      for (const name of this.met.values()) seen[name] = (seen[name] ?? 0) + 1;
      const m: Mark = {
        difficulty: was?.difficulty ?? 0, quality: was?.quality ?? 0, ...verdict,
        hits: this.live.hits, damage: r(this.live.damage), damageOther: r(this.live.damageOther), outsideSec: r(this.outside), seconds: r(this.time),
        ...(this.mode === 'layered' ? { with: seen, window: this.window } : {}), boss: BOSS_TEXT[boss].name, knobs: this.s.host?.labInfo().p ?? was?.knobs ?? null, at,
      };
      marks[this.slot] = m;
    }
    this.data[it.id] = { ...old, attack: it.group === 'Общие' ? it.name : `${it.group}: ${it.name}`, kind: it.kind, module, note: this.note.value.trim(), at, marks };
    this.store();
    this.paint();
  }
  private store() {
    localStorage.setItem(KEY, JSON.stringify(this.data));
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.flush(), 500);
  }

  /** Write everything to feedback/attacks.json through the dev server. */
  private flush() {
    if (!this.saveTimer) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = 0;
    fetch('/__lab', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(this.data), keepalive: true })
      .then((r) => r.json())
      .then((r) => { if (!r.ok) throw new Error(); this.state.textContent = 'Сохранено в feedback/attacks.json'; })
      .catch(() => { this.state.textContent = 'Сохранено в браузере. Dev-сервер не отвечает, файл не обновлён.'; });
  }

  /** Puts on the clipboard whatever changed since the last time. With nothing new the last portion goes there again. */
  private copy() {
    const rows: string[] = [], given: [Entry, Record<string, string>][] = [];
    for (const id of [...this.items.map((q) => q.id), WINDOW]) {
      const d = this.data[id];
      if (!d) continue;
      const now = lines(d), was = d.sent ?? {};
      const fresh = Object.keys(now).filter((k) => now[k] !== was[k]).map((k) => `  ${now[k]}`);
      for (const k in was) if (!(k in now)) fresh.push(`  ${k === 'note' ? 'заметка' : k === 'sizes' ? 'размеры' : k === 'free' ? 'поправка окна' : k}: убрано, снова как в игре`);
      if (!fresh.length) continue;
      rows.push([`${d.attack} (${d.module})`, ...fresh].join('\n'));
      given.push([d, now]);
    }
    const last = localStorage.getItem(KEY + '-copied') ?? '', text = rows.length ? rows.join('\n') : last;
    if (!text) { this.state.textContent = 'Пока нечего копировать.'; return; }
    navigator.clipboard.writeText(text).then(() => {
      for (const [d, now] of given) d.sent = now;
      if (rows.length) { localStorage.setItem(KEY + '-copied', text); this.store(); }
      this.state.textContent = rows.length ? `Скопировано нового: ${rows.length}` : 'Нового нет, в буфере снова прошлая порция.';
    }, () => { this.state.textContent = 'Браузер не дал доступ к буферу обмена.'; });
  }

  update(dt: number) {
    if (this.s.paused) return;
    this.time += dt;
    if (this.s.client.outside) this.outside += dt;
    const info = this.s.host!.labInfo(), share = (v: number) => `${Math.round((v / Math.max(this.time, 0.1)) * 100)}%`;
    if (!this.s.client.frame.haz.some((h) => h.s === Live)) this.calm += dt;
    if (info.seen > info.budget) this.over += dt;
    this.stats.textContent = `Ударов: ${this.live.hits}. Время: ${Math.floor(this.time)} с. За окном: ${this.outside.toFixed(1)} с${this.mode === 'layered' ? `. Без угрозы: ${share(this.calm)}. Сверх бюджета: ${share(this.over)}` : ''}`;
    for (const l of [...info.layers, ...info.tails]) if (!info.own(l.id)) this.met.set(l.id, l.name);
    const mine = info.layers.find((l) => info.own(l.id));
    if (mine && mine.dur !== this.dur) { this.dur = mine.dur; this.paintFree(); }
    if (info.freed && info.freed !== this.freed) this.release();
    this.freed = info.freed;
    if (this.mode === 'layered') this.phases.forEach((b, i) => b.classList.toggle('is-on', i === this.s.client.phaseIdx));
    this.drawMeter(info);
  }

  /** The moment when the rated attack stopped taking its budget: a sound and a slip at the top of the window. */
  private release() {
    const l = this.scene.layout;
    this.signal.style.left = `${(l.ax + ARENA.w / 2) * l.px}px`;
    this.signal.style.top = `${(l.ay + ARENA.h - 26) * l.px}px`;
    this.signal.hidden = false;
    this.signal.getAnimations().forEach((a) => a.cancel());
    const a = this.signal.animate([{ opacity: 1, scale: 1.25 }, { opacity: 1, scale: 1, offset: 0.2 }, { opacity: 1, scale: 1, offset: 0.75 }, { opacity: 0, scale: 1 }], { duration: 900 });
    a.onfinish = () => { this.signal.hidden = true; };
    this.ping();
  }

  private shown = '';
  /** The layering budget as a bar of four places; the ones this tier does not open are closed. */
  private drawMeter(info: ReturnType<NonNullable<Session['host']>['labInfo']>) {
    const solo = this.mode === 'solo', used = info.layers.reduce((s, l) => s + l.cost, 0), open = solo ? MAX : info.budget;
    const key = [solo, open, ...info.layers.map((l) => l.id), 'tails', ...info.tails.map((l) => l.id)].join();
    if (key === this.shown) return;
    this.shown = key;
    const bar = el('div', 'lab-bar');
    for (const l of info.layers) {
      const b = el('span', info.own(l.id) ? 'is-own' : '', `${l.name}, ${SIZE_NAMES[l.size].toLowerCase()}`);
      b.title = b.textContent!;
      b.style.width = `${(l.cost / MAX) * 100}%`;
      bar.append(b);
    }
    if (open < MAX) { const c = el('i'); c.style.width = `${((MAX - open) / MAX) * 100}%`; c.title = 'Откроется со второго тира'; bar.append(c); }
    this.meter.replaceChildren(el('p', '', solo ? `Занимает ${used} из ${MAX} мест` : `Занято ${used} из ${open}`), bar, el('p', 'lab-tails', solo ? '' : info.tails.length ? `Сверх бюджета доигрывают: ${info.tails.map((l) => l.name).join(', ')}` : 'Сверх бюджета ничего'));
  }

  destroy() {
    this.flush();
    this.s.client.onDamage = null;
    removeEventListener('keydown', this.onKey);
    this.root.remove();
    this.signal.remove();
    reserved.right = 0;
    this.scene.relayout();
  }
}
