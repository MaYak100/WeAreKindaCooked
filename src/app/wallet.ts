import { CATALOG, KINDS, PRICE, STARTER, VETERAN, type Kind } from '../config/shop';

/**
 * Scripts and found things of this browser, in localStorage.
 * - Scripts and things lie under one key, so a purchase is one write: it cannot take the scripts and lose the thing.
 * - Every change reads the store again first: two open tabs add up instead of overwriting each other.
 * - A second copy is written after the first; it is used when the first cannot be read.
 * - Ids this build does not know are kept: an older tab must not throw away what a newer one has found.
 */
export const WALLET_KEY = 'wakc-wallet';
const KEY = WALLET_KEY, COPY = 'wakc-wallet-copy';
type Store = Pick<Storage, 'getItem' | 'setItem'>;
interface Data { v: 1; scripts: number; found: Record<Kind, string[]> }

const parse = (text: string | null): Data | null => {
  if (!text) return null;
  try {
    const d = JSON.parse(text);
    if (!d || !Number.isSafeInteger(d.scripts) || d.scripts < 0 || typeof d.found !== 'object' || !d.found) return null;
    const list = (k: Kind) => [...new Set((Array.isArray(d.found[k]) ? d.found[k] : []).filter((x: unknown): x is string => typeof x === 'string'))] as string[];
    return { v: 1, scripts: d.scripts, found: { skin: list('skin'), color: list('color'), eyes: list('eyes') } };
  } catch { return null; }
};

export class Wallet {
  /** The last known state: what counts when the browser does not let us store anything. */
  private mem: Data;
  /** False after a failed write: the player should know that nothing will be kept. */
  saved = true;
  private subs = new Set<() => void>();

  /** `veteran`: played before the wardrobe came. Matters only for the very first wallet. */
  constructor(private store: Store | null, veteran = false) {
    this.mem = { v: 1, scripts: 0, found: Object.fromEntries(KINDS.map((k) => [k, veteran ? [...VETERAN[k]] : []])) as unknown as Data['found'] };
    const old = this.read();
    if (old) this.mem = old; else this.write(this.mem);
  }
  private read(): Data | null {
    try { return parse(this.store?.getItem(KEY) ?? null) ?? parse(this.store?.getItem(COPY) ?? null); } catch { return null; }
  }
  private write(d: Data) {
    this.mem = d;
    const text = JSON.stringify(d);
    try {
      if (!this.store) throw 0;
      this.store.setItem(KEY, text);
      this.saved = this.store.getItem(KEY) === text;
      this.store.setItem(COPY, text);
    } catch { this.saved = false; }
    for (const f of this.subs) f();
  }
  /** The state to change: from the store, unless the last write did not get there. */
  private fresh(): Data { return structuredClone((this.saved ? this.read() : null) ?? this.mem); }

  /** Something else changed the store (another tab). */
  refresh() { this.mem = this.fresh(); for (const f of this.subs) f(); }
  onChange(f: () => void) { this.subs.add(f); return () => { this.subs.delete(f); }; }

  get scripts() { return this.mem.scripts; }
  has(kind: Kind, id: string) { return STARTER[kind].includes(id) || this.mem.found[kind].includes(id); }
  left(kind: Kind) { return CATALOG[kind].filter((id) => !this.has(kind, id)); }

  earn(n: number) {
    if (!Number.isSafeInteger(n) || n <= 0) return;
    const d = this.fresh();
    d.scripts = Math.min(Number.MAX_SAFE_INTEGER, d.scripts + n);
    this.write(d);
  }
  /** Opens an archive: pays and gives a random thing that is not there yet. Null when there is nothing left or too little money. */
  open(kind: Kind, random: () => number = Math.random): string | null {
    const d = this.fresh();
    this.mem = d;
    const rest = this.left(kind);
    if (!rest.length || d.scripts < PRICE[kind]) return null;
    const id = rest[Math.min(rest.length - 1, Math.floor(random() * rest.length))];
    d.scripts -= PRICE[kind];
    d.found[kind].push(id);
    this.write(d);
    return id;
  }
}

/**
 * Asks the browser not to clear our data when the disk is short. Called from a click in the wardrobe, never during a fight:
 * Firefox asks the player about it.
 */
export function keepStorage() { try { void navigator.storage?.persist?.().catch(() => {}); } catch { /* not there */ } }
