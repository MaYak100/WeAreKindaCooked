import type { BossId } from '../core/types';
import { T } from '../text';
import type { HudPlayer, LayoutInfo } from './api';
import { bossAvatar, virusAvatar, type Avatar } from './avatar';
import { clamp01, h, setPlayerVars, txt } from './dom';
import { animAdd, reduced } from './motion';
import { Slip, slip } from './slip';
import { fillBuild } from './build';

interface Card {
  slip: Slip;
  av: Avatar;
  name: HTMLElement;
  chips: HTMLElement;
  fills: HTMLElement[];
  trails: HTMLElement[];
  status: HTMLElement;
  statusText: HTMLElement;
  statusBar: HTMLElement;
  ups: HTMLElement;
  upsKey: string;
  last: string;
  hp: number;
  trailV: number;
  trailTimer: number;
  hurtTimer: number;
}

/** HP chips: one per 25 HP, 3..8 of them. */
const chipCount = (max: number) => Math.max(3, Math.min(8, Math.round(max / 25)));
/** Upgrade stickers on a card: more would squeeze the name out with 4 players; the rest becomes "+N". */
const UPS_CAP = 3;

/**
 * Fight HUD.
 * Title bar (off-white paper drawn by the canvas): boss icon, boss name, wide HP bar with notches at 1/3 and 2/3, tier.
 * The right 46 game units of the bar stay free for the window buttons.
 * Player cards: a centred row under the window, nothing on top of the arena.
 */
export function createHud(layer: HTMLElement) {
  const el = h('div', 'hud');

  // --- title bar ---
  const title = h('div', 'tb');
  const iconSpot = h('span', 'tb-icon');
  const bossName = h('span', 'tb-name');
  let iconId: BossId | null = null;

  const hp = h('div', 'bhp', { role: 'progressbar', 'aria-label': T().bossHp, 'aria-valuemin': '0', 'aria-valuemax': '100' });
  const hpTrail = h('span', 'bhp-trail');
  const hpFill = h('span', 'bhp-fill');
  const notch1 = h('span', 'bhp-notch', { style: 'left: 33.333%' });
  const notch2 = h('span', 'bhp-notch', { style: 'left: 66.667%' });
  hp.append(h('span', 'bhp-track', null, hpTrail, hpFill), notch1, notch2);

  const tier = slip({ paper: 'yellow', tilt: 3, cls: 'tier-badge', cut: 3, sticker: true });
  const tierText = h('b');
  const tierK = h('span', 'tier-k', null, T().tier);
  tier.face.append(tierK, tierText);
  let tierVal = -1;
  title.append(iconSpot, bossName, hp, tier.root);

  // --- players ---
  const players = h('div', 'pws');
  const cards = new Map<string, Card>();
  let selfId: string | null = null;

  const ability = slip({ paper: 'ink', tilt: -4, cls: 'ability', cut: 3, sticker: true });
  ability.root.hidden = true;
  const abGlyph = h('span', 'ability-glyph');
  const abKey = h('kbd', 'ability-key');
  ability.face.append(abGlyph, abKey);
  let abReady = -1;
  let abKeyStr = '';

  el.append(title, players);
  layer.append(el);

  let on = false;
  let px = 3;

  // --- boss HP state ---
  let f = 1, trail = 1, lastF = -1, lastPhase = -1, lastT = 0, trailW = -1;

  function wobble() {
    if (reduced()) return;
    animAdd(hp, [
      { transform: 'translateY(0) rotate(0deg)' },
      { transform: `translateY(${-1.5 * px}px) rotate(-0.8deg)` },
      { transform: `translateY(${0.8 * px}px) rotate(0.5deg)` },
      { transform: 'translateY(0) rotate(0deg)' },
    ], { duration: 380, easing: 'ease-out' });
  }

  function makeCard(p: HudPlayer): Card {
    const s = slip({ paper: 'white', cls: 'pw', cut: 5, maxTilt: 1.6, sticker: true });
    const av = virusAvatar(p.color, p.skin, 64, 'pw-av');
    const name = h('span', 'pw-name');
    const chips = h('span', 'pw-chips');
    const statusText = h('span', 'pw-status-text');
    const statusBar = h('span', 'pw-status-bar');
    const status = h('span', 'pw-status', null, statusText, h('span', 'pw-status-track', null, statusBar));
    const ups = h('span', 'build pw-ups');
    ups.hidden = true;
    s.face.append(h('span', 'pw-tab', null, av.el), h('span', 'pw-main', null, h('span', 'pw-top', null, name, ups), chips, status));
    return {
      slip: s, av, name, chips, fills: [], trails: [], status, statusText, statusBar, ups, upsKey: '',
      last: '', hp: -1, trailV: 1, trailTimer: 0, hurtTimer: 0,
    };
  }

  function buildChips(c: Card, n: number) {
    if (c.fills.length === n) return;
    c.fills = []; c.trails = [];
    c.chips.replaceChildren();
    for (let i = 0; i < n; i++) {
      const t = h('i', 'pw-trail'), fl = h('i', 'pw-fill');
      c.trails.push(t); c.fills.push(fl);
      c.chips.append(h('span', 'pw-chip', null, t, fl));
    }
  }

  const setChips = (els: HTMLElement[], frac: number) => {
    const n = els.length;
    els.forEach((e, i) => { e.style.transform = `scaleX(${clamp01(frac * n - i)})`; });
  };

  function updateCard(c: Card, p: HudPlayer) {
    const max = Math.max(1, p.maxHp);
    const hpF = clamp01(p.hp / max);
    const fadeF = clamp01(p.fade);
    const revF = clamp01(p.revive);
    const upsKey = (p.taken ?? []).join(',');
    if (upsKey !== c.upsKey) { c.upsKey = upsKey; fillBuild(c.ups, p.taken ?? [], UPS_CAP); }
    const key = [p.name, p.color, p.skin, p.state, hpF.toFixed(3), max, Math.round(fadeF * 100), revF.toFixed(2), p.self].join('|');
    if (key === c.last) return;
    c.last = key;
    const r = c.slip.root;
    txt(c.name, p.name || 'virus');
    r.title = p.name;
    c.av.setLook(p.color, p.skin);
    setPlayerVars(r, p.color);
    r.dataset.state = p.state;
    r.classList.toggle('is-self', p.self);
    r.classList.toggle('is-low', p.state === 'alive' && hpF <= 0.3);
    r.classList.toggle('is-reviving', p.state === 'dead' && revF > 0);
    buildChips(c, chipCount(max));
    if (p.state === 'alive') {
      setChips(c.fills, hpF);
      if (c.hp >= 0 && hpF < c.hp - 0.001) {
        // took a hit: a small jolt, hurt eyes, the lost part lingers in yellow
        if (!reduced()) {
          animAdd(r, [
            { transform: 'translate(0,0)' }, { transform: `translate(${-px}px, ${0.6 * px}px) rotate(-1.5deg)` },
            { transform: `translate(${px}px, 0) rotate(1deg)` }, { transform: 'translate(0,0)' },
          ], { duration: 240, easing: 'ease-out' });
        }
        c.av.setMood('hurt');
        clearTimeout(c.hurtTimer);
        c.hurtTimer = window.setTimeout(() => c.av.setMood('ok'), 380);
        clearTimeout(c.trailTimer);
        c.trailTimer = window.setTimeout(() => { c.trailV = hpF; setChips(c.trails, hpF); }, 450);
      } else if (hpF > c.trailV || c.hp < 0) {
        c.trailV = hpF;
        setChips(c.trails, hpF);
      }
      c.hp = hpF;
    } else if (p.state === 'dead') {
      c.av.setMood('hurt');
      txt(c.statusText, revF > 0 ? T().restoring : T().deleting);
      c.statusBar.style.transform = `scaleX(${revF > 0 ? revF : fadeF})`;
      r.style.setProperty('--fade', fadeF.toFixed(2));
      c.hp = 0;
      c.trailV = 0;
      setChips(c.trails, 0);
      setChips(c.fills, 0);
    } else {
      c.av.setMood('ok');
      txt(c.statusText, T().backNextBoss);
      c.hp = -1;
    }
    if (p.state !== 'dead') r.style.removeProperty('--fade');
  }

  function placeAbility() {
    const selfC = selfId ? cards.get(selfId) : null;
    if (selfC) selfC.slip.root.after(ability.root);
    else players.append(ability.root);
  }

  return {
    show(v: boolean) {
      if (v === on) return;
      on = v;
      el.classList.toggle('is-on', v);
      if (v) {
        tier.slap(200, { from: 1.4 });
        [...cards.values()].forEach((c, i) => c.slip.slap(120 + i * 70, { sound: false, from: 1.3 }));
        if (!ability.root.hidden) ability.slap(380, { sound: false, from: 1.3 });
      }
    },
    layout(l: LayoutInfo) {
      px = l.px;
    },
    /** The language changed: the few words that stay on the HUD. */
    relabel() {
      txt(tierK, T().tier);
      hp.setAttribute('aria-label', T().bossHp);
      for (const c of cards.values()) c.last = '';
    },
    setBoss(b: { id: BossId; name: string; title: string } | null) {
      // The window belongs to a process: the bar shows its name, like a terminal would. The human name is on the intro strip.
      txt(bossName, b?.title ?? '');
      bossName.title = b?.name ?? '';
      el.classList.toggle('has-boss', !!b);
      if (b && b.id !== iconId) {
        iconId = b.id;
        iconSpot.replaceChildren(bossAvatar(b.id, 64, 'tb-av'));
      }
      if (!b) { iconId = null; iconSpot.replaceChildren(); }
      if (b) { lastF = -1; lastPhase = -1; f = 1; trail = 1; trailW = -1; }
    },
    setBossHp(frac: number, phase: number) {
      const now = performance.now();
      const dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 0;
      lastT = now;
      f = clamp01(frac);
      if (f !== lastF) {
        hpFill.style.transform = `scaleX(${f})`;
        if (Math.abs(f - lastF) > 0.004) hp.setAttribute('aria-valuenow', String(Math.round(f * 100)));
        lastF = f;
      }
      if (f > trail || trailW < 0) trail = f;
      else if (trail > f) trail = Math.max(f, trail - (trail - f) * Math.min(1, dt * 1.6)); // damage is continuous: a short yellow tail
      if (Math.abs(trail - trailW) > 0.0005) { hpTrail.style.transform = `scaleX(${trail})`; trailW = trail; }
      if (phase !== lastPhase) {
        if (lastPhase >= 0 && phase > lastPhase) {
          wobble();
          const n = phase === 1 ? notch2 : phase === 2 ? notch1 : null;
          n?.classList.remove('is-broken'); void n?.offsetWidth; n?.classList.add('is-broken');
        }
        if (phase === 0) { notch1.classList.remove('is-broken'); notch2.classList.remove('is-broken'); }
        lastPhase = phase;
      }
    },
    setTier(t: number, bump: boolean) {
      if (t === tierVal && !bump) return;
      tierVal = t;
      txt(tierText, String(t));
      if (bump) { tier.retilt(4); tier.bump(0.6); }
    },
    setPlayers(list: HudPlayer[]) {
      const seen = new Set<string>();
      const sorted = [...list].sort((a, b) => Number(b.self) - Number(a.self));
      const self = sorted.find((p) => p.self);
      const selfChanged = (self?.id ?? null) !== selfId;
      selfId = self?.id ?? null;
      let orderChanged = selfChanged;
      sorted.forEach((p) => {
        seen.add(p.id);
        let c = cards.get(p.id);
        if (!c) {
          c = makeCard(p);
          cards.set(p.id, c);
          players.append(c.slip.root);
          orderChanged = true;
          if (on) c.slip.slap(0, { sound: false, from: 1.3 });
        }
        updateCard(c, p);
      });
      for (const [id, c] of cards) {
        if (seen.has(id)) continue;
        cards.delete(id);
        orderChanged = true;
        clearTimeout(c.trailTimer);
        clearTimeout(c.hurtTimer);
        void c.slip.flick({ x: 0, y: 160 });
      }
      if (orderChanged) {
        for (const p of sorted) { const c = cards.get(p.id); if (c) players.append(c.slip.root); }
        placeAbility();
      }
    },
    setAbility(a: { name: string; glyph: string; ready: number; key: string } | null) {
      const r = ability.root;
      if (!a) { r.hidden = true; abReady = -1; return; }
      if (r.hidden) {
        r.hidden = false;
        placeAbility();
        if (on) ability.slap(0, { sound: false, from: 1.4 });
      }
      txt(abGlyph, a.glyph);
      r.title = a.name;
      if (a.key !== abKeyStr) { abKeyStr = a.key; txt(abKey, a.key); }
      const rd = clamp01(a.ready);
      if (Math.abs(rd - abReady) < 0.004 && !(rd >= 1 && abReady < 1)) return;
      const wasReady = abReady >= 1;
      abReady = rd;
      r.style.setProperty('--cd', rd.toFixed(3));
      r.classList.toggle('is-ready', rd >= 1);
      if (rd >= 1 && !wasReady) ability.bump(0.35);
    },
  };
}

export type Hud = ReturnType<typeof createHud>;
