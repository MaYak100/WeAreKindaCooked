import './lab.css';
import { BOSSES, BOSS_IDS, type Unique } from '../config/bosses';
import { BOSS_TEXT } from '../config/bossText';
import { ARENA, DIFFICULTY, SIZES, type Size } from '../config/game';
import { freeOf, sizesOf } from '../config/modules';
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
  knobs: unknown; at: string;
}
/** What ends up in feedback/attacks.json. Marks are kept per mode, tier and size: "solo-1-normal", "layered-4-back". */
interface Entry {
  attack: string; kind: string; module: string; note: string; at: string; marks: Record<string, Mark>;
  /** Sizes the attack should come in, when that differs from the config. */ sizes?: Size[];
  /** Seconds before its end when it should give the budget back, when that differs from the config. */ free?: number;
}

const LEVELS = ['слишком легко', 'легко', 'в самый раз', 'тяжело', 'непроходимо'];
const QUALITY = ['редизайн', 'слабо', 'хорошо', 'отлично'];
const QUALITY_KEYS = ['KeyZ', 'KeyX', 'KeyC', 'KeyV'];
const SIZE_NAMES: Record<Size, string> = { back: 'Фон', normal: 'Обычная', heavy: 'Тяжёлая' };
const TIERS = [1, 4, 8, 12];
const WIDTH = 340;
const KEY = 'wakc-lab';
const MAX = Math.max(...DIFFICULTY.budgets.flatMap((q) => q.phases));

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
  const b = el('button', 'lab-open', 'Разбор атак');
  b.title = 'Все атаки всех боссов по очереди, с оценкой и заметками';
  b.addEventListener('click', open);
  document.body.append(b);
  return b;
}

export class Lab {
  tier = 1;
  private items = buildItems();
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

  constructor(private s: Session, private scene: GameScene, private ping: () => void, private close: () => void) {
    try { this.data = JSON.parse(localStorage.getItem(KEY) ?? '{}');
      for (const k in this.data) if (!this.data[k].marks) delete this.data[k]; // an older format
    } catch { /* a broken store starts empty */ }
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
      for (const k in f) if (f[k].marks && (!this.data[k] || f[k].at > this.data[k].at)) this.data[k] = f[k];
      this.go(this.firstOpen(0));
      // Whatever was written while the dev server was down reaches the file now.
      if (Object.keys(this.data).length) { this.saveTimer = 1; this.flush(); }
    }).catch(() => { /* not the dev server: the browser keeps the notes */ });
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

    const free = el('div', 'lab-row');
    free.title = 'Когда атака перестаёт занимать бюджет и босс может начать следующую';
    free.append(this.freeText, btn('раньше', 'lab-free', () => this.setFree(this.free + 0.2)), btn('позже', 'lab-free', () => this.setFree(this.free - 0.2)));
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
    out.append(btn('К неоценённой', '', () => this.go(this.firstOpen(this.i + 1))), btn('Скопировать эту', '', () => this.copyOne()), btn('Все', '', () => this.copy(Object.keys(this.data))));
    const help = el('p', 'lab-help', '1-5: сложность. Z X C V: качество. L: отдельно или как в бою. T: размер. B: версия другого босса. Запятая и точка: освобождать бюджет раньше или позже. [ и ]: назад и дальше. N: заметка, игра встаёт на паузу. Ctrl+Enter: сохранить и дальше. R: заново. Оценки хранятся отдельно для каждого режима, тира и размера, заметка общая. Галочка «в игру»: в каких размерах босс может брать эту атаку.');
    this.root.append(head, this.list, this.title, this.sub, this.version, modes, tiers, this.phaseRow, sizes, this.meter, free, this.stats, el('p', 'lab-cap', 'Сложность'), rate, el('p', 'lab-cap', 'Сама атака'), quality, this.note, this.state, nav, out, help);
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
    this.freeText.textContent = `Бюджет ${this.free >= 0 ? `за ${this.free.toFixed(1)} с до конца` : `через ${(-this.free).toFixed(1)} с после`}${this.dur ? ` (из ${this.dur.toFixed(1)})` : ''}`;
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
    this.time = this.outside = 0;
    const c = this.s.client;
    c.hp = c.stats.maxHp;
    this.free = d?.free ?? this.configFree(it);
    this.dur = this.freed = 0;
    const h = this.s.host;
    if (h) {
      h.tier = this.tier;
      h.labPlay({ id: boss, move, size: this.size, intensity: DIFFICULTY.intensity(this.tier, it.phase), fight: this.mode === 'layered', phase: this.mode === 'layered' ? this.phase : 0 }, this.s.clock.now());
      h.labFree(this.free);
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
        ...(this.mode === 'layered' ? { with: seen } : {}), boss: BOSS_TEXT[boss].name, knobs: this.s.host?.labInfo().p ?? was?.knobs ?? null, at,
      };
      marks[this.slot] = m;
    }
    this.data[it.id] = { ...(old?.sizes ? { sizes: old.sizes } : {}), ...(old?.free !== undefined ? { free: old.free } : {}), attack: it.group === 'Общие' ? it.name : `${it.group}: ${it.name}`, kind: it.kind, module, note: this.note.value.trim(), at, marks };
    localStorage.setItem(KEY, JSON.stringify(this.data));
    this.paint();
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

  /** The attack on the screen; if nothing is written about it yet, the one that was rated last. */
  private copyOne() {
    const here = this.items[this.i].id, has = (id: string) => { const d = this.data[id]; return !!d && (!!d.note || !!d.sizes || d.free !== undefined || Object.values(d.marks).some((m) => m.difficulty || m.quality)); };
    const last = Object.keys(this.data).filter(has).sort((a, b) => this.data[b].at.localeCompare(this.data[a].at))[0];
    this.copy([has(here) || !last ? here : last]);
  }
  private copy(ids: string[]) {
    const rows = this.items.filter((q) => ids.includes(q.id)).map((q) => this.data[q.id]).filter((d) => d && (d.note || d.sizes || d.free !== undefined || Object.values(d.marks).some((m) => m.difficulty || m.quality)));
    const text = rows.map((d) => [`${d.attack} (${d.module})${d.sizes ? `, размеры: ${d.sizes.map((z) => SIZE_NAMES[z]).join(', ')}` : ''}${d.free !== undefined ? `, бюджет за ${d.free} с до конца` : ''}`,
      ...Object.entries(d.marks).map(([k, m]) => `  ${k}: сложность ${m.difficulty ? `${m.difficulty} ${LEVELS[m.difficulty - 1]}` : 'нет'}, атака ${QUALITY[m.quality - 1] ?? 'без оценки'}, ударов ${m.hits} за ${m.seconds} с`),
      ...(d.note ? [`  ${d.note}`] : [])].join('\n')).join('\n');
    navigator.clipboard.writeText(text).then(() => { this.state.textContent = rows.length === 1 ? `Скопировано: ${rows[0].attack}` : rows.length ? `Скопировано атак: ${rows.length}` : 'Здесь пока нечего копировать.'; }, () => { this.state.textContent = 'Браузер не дал доступ к буферу обмена.'; });
  }

  update(dt: number) {
    if (this.s.paused) return;
    this.time += dt;
    if (this.s.client.outside) this.outside += dt;
    this.stats.textContent = `Ударов: ${this.live.hits}. Время: ${Math.floor(this.time)} с. За окном: ${this.outside.toFixed(1)} с`;
    const info = this.s.host!.labInfo();
    for (const l of info.layers) if (!info.own(l.id)) this.met.set(l.id, l.name);
    const mine = info.layers.find((l) => info.own(l.id));
    if (mine && isFinite(mine.dur) && mine.dur !== this.dur) { this.dur = mine.dur; this.paintFree(); }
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
  /** The layering budget as a bar of four places; the ones this tier and phase do not open yet are closed. */
  private drawMeter(info: ReturnType<NonNullable<Session['host']>['labInfo']>) {
    const solo = this.mode === 'solo', used = info.layers.reduce((s, l) => s + l.cost, 0), open = solo ? MAX : info.budget;
    const key = [solo, open, ...info.layers.map((l) => l.id)].join();
    if (key === this.shown) return;
    this.shown = key;
    const bar = el('div', 'lab-bar');
    for (const l of info.layers) {
      const b = el('span', info.own(l.id) ? 'is-own' : '', `${l.name}, ${SIZE_NAMES[l.size].toLowerCase()}`);
      b.title = b.textContent!;
      b.style.width = `${(l.cost / MAX) * 100}%`;
      bar.append(b);
    }
    if (open < MAX) { const c = el('i'); c.style.width = `${((MAX - open) / MAX) * 100}%`; c.title = 'Откроется на следующих фазах и тирах'; bar.append(c); }
    this.meter.replaceChildren(el('p', '', solo ? `Занимает ${used} из ${MAX} мест` : `Занято ${used} из ${open}. Окно бюджета на этом тире ×${info.hold.toFixed(2)}`), bar);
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
