/**
 * Award tags on the summary screen (only when 2+ players ran). The rules are in src/core/awards.ts, the pictograms in src/ui/tags.ts.
 * `paper` / `ink`: the sticker's two tones. Never red: red is danger.
 */
export type TagId =
  | 'absolute' | 'damage' | 'revives' | 'laps' | 'hurt'
  | 'damage2' | 'revives2' | 'laps2' | 'hurt2' | 'idle';

export interface TagDef { name: string; desc: string; paper: string; ink: string }

export const TAGS: Record<TagId, TagDef> = {
  absolute: { name: 'Absolute', desc: 'Most damage and most restores. No notes.', paper: '#f4b400', ink: '#7a5200' },
  damage: { name: 'CPU Hog', desc: 'Did the most damage to the programs.', paper: '#4cb4ff', ink: '#0e3f78' },
  revives: { name: 'System Restore', desc: 'Brought the most friends back.', paper: '#3cf0b2', ink: '#0a5e45' },
  laps: { name: 'Infinite Loop', desc: 'Drove the most laps around the bosses.', paper: '#b79cff', ink: '#3d2490' },
  hurt: { name: 'Blue Screen', desc: 'Took the most damage and kept going.', paper: '#2f4deb', ink: '#ffffff' },
  // Runner-ups: the same pictogram on a paler sheet.
  damage2: { name: 'Background Process', desc: 'Did a solid share of the damage.', paper: '#c8e8ff', ink: '#1f5fa8' },
  revives2: { name: 'Backup Copy', desc: 'Brought friends back too.', paper: '#c4ffe9', ink: '#0f7a59' },
  laps2: { name: 'Side Loop', desc: 'Put in a good few laps.', paper: '#e8deff', ink: '#5a3fc0' },
  hurt2: { name: 'Bad Sector', desc: 'Took a beating too.', paper: '#b9c6ff', ink: '#1d2f9e' },
  idle: { name: 'Idle Process', desc: 'Was also there.', paper: '#cfc9e6', ink: '#4a4470' },
};
