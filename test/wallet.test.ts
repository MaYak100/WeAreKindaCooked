import { describe, expect, it } from 'vitest';
import { Wallet } from '../src/app/wallet';
import { PLAYER_COLORS } from '../src/config/palette';
import { CATALOG, KINDS, PRICE, STARTER, VETERAN, bossScripts } from '../src/config/shop';

const store = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
};

describe('wallet', () => {
  it('a boss gives 2 + 2^(tier-1), without a ceiling', () => {
    expect([1, 2, 3, 4, 5, 6, 12].map(bossScripts)).toEqual([3, 4, 6, 10, 18, 34, 2050]);
  });
  it('the catalogue has no strays: starters and veteran things exist, nothing twice', () => {
    for (const k of KINDS) {
      expect(new Set(CATALOG[k]).size).toBe(CATALOG[k].length);
      for (const id of [...STARTER[k], ...VETERAN[k]]) expect(CATALOG[k]).toContain(id);
    }
    expect(CATALOG.color.length).toBe(PLAYER_COLORS.length);
    // The host hands out a starter colour when one is taken: they must be the first in the list.
    expect(PLAYER_COLORS.slice(0, 4).map((c) => c.name)).toEqual(STARTER.color);
  });
  it('scripts and things are there after a reload', () => {
    const s = store(), w = new Wallet(s);
    w.earn(35);
    const id = w.open('skin', () => 0)!;
    expect(w.scripts).toBe(35 - PRICE.skin);
    const again = new Wallet(s);
    expect(again.scripts).toBe(35 - PRICE.skin);
    expect(again.has('skin', id)).toBe(true);
    expect(again.has('skin', 'mace')).toBe(true);
  });
  it('archives never repeat and end; without money nothing happens', () => {
    const w = new Wallet(store());
    expect(w.open('color')).toBeNull();
    w.earn(100000);
    const got = new Set<string>(), n = w.left('color').length;
    for (let i = 0; i < n; i++) got.add(w.open('color')!);
    expect(got.size).toBe(n);
    const scripts = w.scripts;
    expect(w.open('color')).toBeNull();
    expect(w.scripts).toBe(scripts);
  });
  it('two tabs add up', () => {
    const s = store(), a = new Wallet(s), b = new Wallet(s);
    a.earn(20); b.earn(5); a.earn(1);
    expect(new Wallet(s).scripts).toBe(26);
    a.open('eyes', () => 0); b.earn(2);
    const c = new Wallet(s);
    expect(c.scripts).toBe(26 - PRICE.eyes + 2);
    expect(c.left('eyes').length).toBe(CATALOG.eyes.length - STARTER.eyes.length - 1);
  });
  it('survives a broken main record, unknown ids and a store that refuses', () => {
    const s = store(), w = new Wallet(s);
    w.earn(12);
    s.m.set('wakc-wallet', '{"v":1,"coi');
    expect(new Wallet(s).scripts).toBe(12);
    s.m.set('wakc-wallet', JSON.stringify({ v: 1, scripts: 3, found: { skin: ['from-the-future'], color: [], eyes: [] } }));
    const f = new Wallet(s); f.earn(1);
    expect(s.m.get('wakc-wallet')).toContain('from-the-future');
    const full = new Wallet({ getItem: () => null, setItem: () => { throw new Error('quota'); } });
    full.earn(50); full.open('skin');
    expect(full.scripts).toBe(50 - PRICE.skin);
    expect(full.saved).toBe(false);
  });
  it('who played before keeps what was free; only the first time', () => {
    const s = store(), w = new Wallet(s, true);
    expect(w.has('skin', 'sun') && w.has('color', 'snow') && w.has('color', 'lime')).toBe(true);
    expect(new Wallet(store()).has('skin', 'sun')).toBe(false);
    const t = store(); new Wallet(t);
    expect(new Wallet(t, true).has('skin', 'sun')).toBe(false);
  });
});
