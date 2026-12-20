/**
 * The language of this browser. Russian by default; `?lang=en` or the settings change it, the choice is kept in localStorage.
 * Only the interface and the descriptions are translated: names (bosses and their lines and attacks, upgrades, awards, skins),
 * the intro and the desktop stay English, so everybody in a room calls things the same.
 */
import { TAGS, type TagId } from '../config/tags';
import { UPGRADES } from '../config/upgrades';
import { EN, type Text } from './en';
import { RU, RU_TAG_DESC, RU_UPGRADE_DESC } from './ru';

export type Lang = 'ru' | 'en';
export const LANGS: { id: Lang; name: string }[] = [{ id: 'ru', name: 'Русский' }, { id: 'en', name: 'English' }];
const KEY = 'wakc-lang';
const isLang = (v: unknown): v is Lang => v === 'ru' || v === 'en';

function first(): Lang {
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (isLang(q)) return q;
    const s = localStorage.getItem(KEY);
    if (isLang(s)) return s;
  } catch { /* tests, private mode */ }
  return 'ru';
}

let cur: Lang = first();
const subs = new Set<(l: Lang) => void>();
const mark = () => { if (typeof document !== 'undefined') document.documentElement.lang = cur; };
mark();

export const lang = () => cur;
/** The strings of the current language. Call it when the text is shown, not once at import. */
export const T = (): Text => (cur === 'ru' ? RU : EN);

export function setLang(l: Lang) {
  if (l === cur) return;
  cur = l;
  try { localStorage.setItem(KEY, l); } catch { /* private mode */ }
  mark();
  for (const f of subs) f(l);
}
/** Called after every change of the language; returns the way to stop. */
export function onLang(f: (l: Lang) => void) { subs.add(f); return () => { subs.delete(f); }; }

// ------------------------------------------------------------------ descriptions by id (the names stay English)
/** An upgrade or an ability (an ability has the id of its upgrade). */
export function upgradeText(id: string) {
  const u = UPGRADES.find((q) => q.id === id);
  return { name: u?.name ?? id, desc: (cur === 'ru' ? RU_UPGRADE_DESC[id] : null) ?? u?.desc ?? '' };
}

export const tagText = (id: TagId) => ({ name: TAGS[id].name, desc: (cur === 'ru' ? RU_TAG_DESC[id] : null) ?? TAGS[id].desc });
