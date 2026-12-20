import { describe, expect, it } from 'vitest';
import { TAGS, type TagId } from '../src/config/tags';
import { UPGRADES } from '../src/config/upgrades';
import { RU_TAG_DESC, RU_UPGRADE_DESC } from '../src/text/ru';

describe('russian text', () => {
  it('describes every upgrade and award (their names stay English)', () => {
    expect(UPGRADES.filter((u) => !RU_UPGRADE_DESC[u.id]).map((u) => u.id)).toEqual([]);
    expect((Object.keys(TAGS) as TagId[]).filter((t) => !RU_TAG_DESC[t])).toEqual([]);
  });
});
