/**
 * English: every line of the interface. Names stay English in every language and live where they are defined: bosses and their
 * lines and attacks (src/config/bossText.ts), upgrades and abilities, award tags, skins, colours; also the intro and the desktop.
 * The Russian twin is ru.ts; the compiler checks that it has every key.
 */
export const EN = {
  // --- menu ---
  name: 'Name',
  namePlaceholder: 'your name',
  virusColour: 'Virus colour',
  virusSkin: 'Virus skin',
  solo: 'Solo',
  host: 'Host',
  join: 'Join',
  roomCode: 'Room code',
  codePlaceholder: 'CODE',
  topTier: 'top tier',
  bestTime: (t: string) => `in ${t}`,
  intro: 'Intro',
  introTitle: 'Watch the intro again',
  guide: 'Guide',
  guideTitle: 'How to play',
  dismiss: 'dismiss',

  // --- settings ---
  settings: 'Settings',
  language: 'Language',
  sound: 'Sound',
  volume: 'Volume',
  soundOn: 'Sound on',
  soundOff: 'Sound off',
  mute: 'Mute sound',

  // --- guide ---
  gotIt: 'Got it',
  keyboard: 'Keyboard',
  gamepad: 'Gamepad',
  space: 'Space',
  steer: 'Steer',
  drift: 'Drift',
  ability: 'Ability',
  upgrade: 'Upgrade',
  laps: 'Laps',
  revive: 'Revive',
  danger: 'Danger',
  controls: 'Controls',
  keysSteer: ['A D, arrows', 'stick, d-pad'],
  keysDrift: ['Space, Shift, S', 'A, RB, RT'],
  keysAbility: ['E, Enter, Q, W', 'X, B, LB, LT'],
  keysUpgrade: ['1 2 3, mouse', 'stick + A'],
  guideSteer: 'You never stop. The distance your team drives is the damage.',
  guideDrift: 'Hold to drift, let go to boost.',
  guideLaps: 'A full circle around the boss is bonus damage.',
  guideRevive: 'A dead friend is a pile of scraps. Drive a full circle around it.',
  guideDanger: 'Red paper hurts. Dashed outline first, solid sheet when it hits. Outside the window you lose HP.',

  // --- connecting, lobby ---
  cancel: 'Cancel',
  opening: 'Opening a port...',
  looking: (code: string) => `Looking for room ${code}...`,
  copyHint: 'click to copy the invite link',
  copied: 'link copied',
  freeSeat: 'free seat',
  prevSkin: 'Previous skin',
  nextSkin: 'Next skin',
  anotherSkin: 'another skin',
  hostTag: 'host',
  youTag: 'you',
  start: 'Start',
  waitHost: 'waiting for the host',
  leave: 'Leave',

  // --- intro buttons ---
  powerOn: 'Power on',
  skip: 'Skip',

  // --- fight ---
  bossHp: 'Boss HP',
  tier: 'tier',
  tierN: (n: number) => `tier ${n}`,
  phaseN: (n: number) => `phase ${n}`,
  deletedIn: (t: string) => `deleted in ${t}`,
  restoring: 'restoring',
  deleting: 'deleting',
  backNextBoss: 'back next boss',
  pickOne: 'Pick one',
  waitFriends: (n: number, of: number) => `waiting for friends · ${n}/${of}`,
  passive: 'passive',
  abilityTag: 'ability',
  pressKey: (name: string, key: string) => `${name}: press ${key}`,
  wiped: (who: string) => `${who} wiped the screen`,
  deadSelf: 'You are a pile of paper. A friend has to drive a full circle around you.',
  deadOther: (who: string) => `${who} is in pieces. Circle the scraps to restore them!`,
  outSelf: 'File deleted. You are back after this boss.',
  outOther: (who: string) => `${who} was permanently deleted (until the next boss).`,
  restored: (by: string, who: string) => `${by} restored ${who}`,
  restoredYou: 'you',
  somebody: 'Somebody',
  lapHint: 'Drive circles around the boss: every full lap is bonus damage.',

  // --- summary ---
  deletedBy: 'Deleted by',
  nobody: 'nobody',
  time: 'time',
  bossesDeleted: 'bosses deleted',
  deletedBosses: 'Deleted bosses',
  colDamage: 'damage',
  colDamageTitle: 'Boss HP taken away: distance driven plus lap bonuses',
  colLaps: 'laps',
  colHits: 'hits',
  colDeleted: 'deleted',
  colRevives: 'revives',
  backToLobby: 'Back to lobby',
  thousand: 'k',
  million: 'M',

  // --- problems ---
  cannotOpen: (why: string) => `Could not open the connection: ${why}`,
  newerHost: 'The host has a newer version of the game. Reload the page and join again.',
  roomFull: 'That room is full. Four viruses is a pandemic, five is a crowd.',
  hostLeft: 'The host closed the laptop. The run is over for everyone.',
  noAnswer: (code: string) => `Nobody answered in room ${code}. Check the code, or ask the host to keep the tab open.`,
  hostLost: 'Lost the host. The connection timed out.',
  strictNet: 'A strict network is blocking the connection. The host may need to set up TURN.',
  noRelays: 'Cannot reach the matchmaking relays.',
};

/** The shape every language follows. */
export type Text = typeof EN;
