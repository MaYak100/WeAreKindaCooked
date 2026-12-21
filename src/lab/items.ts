import '../attacks/drafts'; // candidates are not part of the game: their code comes with the lab only
import { BOSSES, BOSS_IDS, type Unique } from '../config/bosses';
import { BOSS_TEXT } from '../config/bossText';
import { DRAFTS, type Draft } from '../config/drafts';
import { moveName } from '../sim/director';
import type { BossId } from '../core/types';

/**
 * What an entry is: a whole fight with a boss, an attack that is in the game, a candidate with a module of its own,
 * or a variation of an attack that exists.
 */
export type Cat = 'fight' | 'game' | 'new' | 'variant';

/** One thing to rate. A shared attack is one item, however many bosses throw it; `variants` are their versions of it. */
export interface Item {
  id: string; name: string; kind: string; variants: { boss: BossId; move: Unique }[];
  /** What the entry is filed under in feedback/attacks.json and on the clipboard: 'Общие', a boss, 'Boss: новые', a family of candidates. */ group: string;
  /** The page of the catalogue: 'fights', 'shared' or a boss id. A fight is also the first card of its boss's page. */ section: string;
  cat: Cat;
  /** A short line under the name in the catalogue. */ line: string;
}

export const QUALITY = ['редизайн', 'слабо', 'хорошо', 'отлично'];
export const SHARED = 'Общие';
export const FIGHTS = 'Бой с боссом';
export const SECTIONS: { key: string; name: string; boss?: BossId }[] = [
  { key: 'fights', name: 'Бои с боссами' }, { key: 'shared', name: 'Общие атаки' },
  ...BOSS_IDS.map((boss) => ({ key: boss, name: BOSS_TEXT[boss].name, boss })),
];
/** How a candidate looks on the screen (Draft.cls), for the author. */
const CLS: Record<Draft['cls'], string> = { screen: 'весь экран', bands: 'полосы и стены', small: 'много мелкого', flash: 'вспышки', chase: 'погоня', force: 'толкает машину' };

const fights = (): Item[] => BOSS_IDS.map((boss) => ({
  id: `fight/${boss}`, name: BOSS_TEXT[boss].name, group: FIGHTS, kind: 'весь бой', section: 'fights', cat: 'fight', line: 'весь бой, как в игре',
  variants: [{ boss, move: BOSSES[boss].own[0] }],
}));

const shared = (): Item[] => {
  const all = new Map<string, Item>();
  for (const boss of BOSS_IDS) for (const move of BOSSES[boss].shared) {
    let it = all.get(move.mod);
    if (!it) { it = { id: `shared/${move.mod}`, name: moveName({ mod: move.mod }), group: SHARED, kind: '', section: 'shared', cat: 'game', line: '', variants: [] }; all.set(move.mod, it); }
    it.variants.push({ boss, move });
  }
  for (const it of all.values()) { it.kind = `общая, боссов: ${it.variants.length}`; it.line = `боссов: ${it.variants.length}`; }
  return [...all.values()];
};

const own = (boss: BossId): Item[] => {
  const def = BOSSES[boss], text = BOSS_TEXT[boss], item = (name: string, move: Unique, line: string): Item =>
    ({ id: `${boss}/${name}`, name, group: text.name, kind: `уникальная, ${line}`, section: boss, cat: 'game', line, variants: [{ boss, move }] });
  return [
    ...def.own.map((move, i) => item(text.own[i], move, i ? 'своя' : 'своя, открывает бой')),
    // Not an attack: from this phase on the whole fight is mirrored. The lab plays it as a mirrored shared attack.
    ...(def.mirror !== undefined && text.mirror ? [item(text.mirror, { meta: 'mirror' }, `режим с фазы ${def.mirror + 1}`)] : []),
  ];
};

/** A candidate. One with a heading of its own (Draft.group) is a family that belongs to no boss: it lies with the shared attacks. */
const draft = (d: Draft): Item => ({
  id: `draft/${d.boss}/${d.id}`, name: d.name, group: d.group ?? `${BOSS_TEXT[d.boss].name}: ${d.kind === 'new' ? 'новые' : 'вариации'}`, kind: `${d.cls}. ${d.idea}`,
  section: d.group ? 'shared' : d.boss, cat: d.kind === 'new' && !d.group ? 'new' : 'variant', line: CLS[d.cls], variants: [{ boss: d.boss, move: d.move }],
});

/**
 * Everything the lab can play, in the order of the catalogue: fights, shared attacks and the families of their variations,
 * then boss by boss: its own attacks in the game, its new candidates, its variations.
 */
export function buildItems(): Item[] {
  const out = [...fights(), ...shared(), ...DRAFTS.filter((d) => d.group).map(draft)];
  for (const boss of BOSS_IDS) {
    const mine = DRAFTS.filter((d) => d.boss === boss && !d.group);
    out.push(...own(boss), ...mine.filter((d) => d.kind === 'new').map(draft), ...mine.filter((d) => d.kind !== 'new').map(draft));
  }
  return out;
}
