import type { ArrowMode } from '../config/arrow';
import type { Look } from '../config/skins';
import type { BossId, PlayerInfo, RunSummary } from '../core/types';

/** What the game asks the UI to show. The UI is DOM-only and knows nothing about the simulation. */
export interface UiCallbacks {
  onSolo(): void;
  onHost(): void;
  onJoin(code: string): void;
  /** The name or a part of the look has changed. */
  onProfile(p: Partial<{ name: string } & Look>): void;
  onStart(): void;
  onLeave(): void;
  onPick(index: number): void;
  onBackToLobby(): void;
  onMute(muted: boolean): void;
  /** The volume slider, 0..1. The game stores it. */
  onVolume(volume: number): void;
  /** The arrow of the own virus. The game stores it. */
  onArrow(a: ArrowMode): void;
  /** UI sounds: the game plays them. */
  onSound(s: 'hover' | 'press' | 'slap' | 'tear'): void;
  /** Menu: watch the intro again. */
  onIntro(): void;
  /** Intro: the monitor is switched on by the player. */
  onIntroStart(): void;
  onIntroSkip(): void;
}

export interface LayoutInfo {
  /** CSS pixels per game unit (fractional). HUD sizes scale with it. */
  px: number;
  /** Arena rectangle (the playfield, without the window chrome) in CSS pixels. */
  arena: { x: number; y: number; w: number; h: number };
  /** Height of the window title bar above the arena, in CSS pixels. The canvas draws the paper bar; the UI puts text and HP on it. */
  titleBar: number;
  view: { w: number; h: number };
}

export interface HudPlayer extends PlayerInfo {
  hp: number;
  maxHp: number;
  state: 'alive' | 'dead' | 'out';
  /** 0..1: how much of the "file" is left before the cloud is deleted. */
  fade: number;
  /** 0..1: revive circle progress. */
  revive: number;
  self: boolean;
  /** Upgrade ids in the order they were picked (missing = none). */
  taken?: string[];
}

export interface UpgradeCard {
  id: string;
  name: string;
  desc: string;
  /** Short label such as "PASSIVE" or "ABILITY". */
  tag: string;
  /** A short text glyph/pictogram drawn big on the card, e.g. ">>" or "[]". */
  glyph: string;
}

export interface Ui {
  setLayout(l: LayoutInfo): void;

  // --- screens (only one visible at a time; hideScreens() for gameplay) ---
  /** `grand`: the end of the intro. First only the logo, as the line of the virus; the rest follows when the scene has stopped. */
  showMenu(o: {
    name: string; look: Look; joinCode?: string; notice?: string; grand?: boolean;
    /** The best run of this browser; hidden when null. */
    best?: { tier: number; bosses: number; time: number } | null;
  }): void;
  /** Buttons over the intro. `gate`: it waits for the player, because browsers allow sound only after a click. */
  showIntro(o: { gate: boolean }): void;
  showConnecting(text: string): void;
  showLobby(o: {
    code: string | null; link: string | null; players: PlayerInfo[]; selfId: string; isHost: boolean; maxPlayers: number;
  }): void;
  hideScreens(): void;
  /** `scripts`: what the player has earned in this run; left out when it was a test. */
  showSummary(s: RunSummary & { isHost: boolean; selfId: string; scripts?: number }): void;

  // --- in-fight HUD ---
  showHud(on: boolean): void;
  setBoss(b: { id: BossId; name: string; title: string } | null): void;
  /** Called every frame; must be cheap. `locked` = unique attacks still locked (0..2). */
  setBossHp(frac: number, phase: number): void;
  setTier(tier: number, bump: boolean): void;
  setPlayers(p: HudPlayer[]): void;
  /** Ability slot. null = empty. ready 0..1 (1 = can be used). */
  setAbility(a: { name: string; glyph: string; ready: number; key: string } | null): void;

  // --- moments ---
  /**
   * The strip that lies over the arriving boss. `spots`: where its bodies stand, game units inside an arena of `arena`;
   * `peel`: seconds until the strip is pulled away (the scene brings the boss to life at the same moment). Defaults: one body in the middle, 2 s.
   */
  bossIntro(o: { id: BossId; name: string; title: string; quip: string; tier: number; spots?: { x: number; y: number }[]; arena?: { w: number; h: number }; peel?: number }): void;
  phaseCall(o: { attack: string; phase: number }): void;
  bossDeleted(o: { name: string; time: number; scripts?: number }): void;
  showUpgrades(cards: UpgradeCard[], seconds: number): void;
  /** Keyboard/gamepad navigation forwarded by the game: -1 left, +1 right, 0 confirm. */
  navUpgrade(dir: -1 | 0 | 1): void;
  setPickStatus(picked: number, total: number): void;
  hideUpgrades(): void;
  /** Small system notification. */
  toast(text: string, kind?: 'info' | 'bad' | 'good', scripts?: number): void;
  /** Dead: a small persistent note explaining what to do. null hides it. */
  setDeadNote(text: string | null): void;
}
