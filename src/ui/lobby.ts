import { SKINS } from '../config/skins';
import { T } from '../text';
import type { PlayerInfo } from '../core/types';
import type { UiCallbacks } from './api';
import { virusAvatar, type Avatar } from './avatar';
import { loader } from './connecting';
import { h, setPlayerVars, txt } from './dom';
import { rand } from './motion';
import type { Screen } from './screen';
import { Slip, playSound, slip, slipButton } from './slip';

export interface LobbyOpts {
  code: string | null; link: string | null; players: PlayerInfo[]; selfId: string; isHost: boolean; maxPlayers: number;
}

interface Seat {
  el: HTMLElement;
  id: string | null;
  card: Slip | null;
  name?: HTMLElement;
  av?: Avatar;
  tag?: HTMLElement;
}

export function createLobby(cb: UiCallbacks): Screen<LobbyOpts> {
  const el = h('div', 'screen screen-lobby');
  let entered = false;
  let o: LobbyOpts | null = null;

  // --- room code ---
  const codeSlip = new Slip({ tag: 'button', paper: 'yellow', tilt: -2, cls: 'room-code', cut: 12 });
  const codeLabel = h('span', 'room-code-label', null, T().roomCode);
  const codeText = h('span', 'room-code-text');
  const codeHint = h('span', 'room-code-hint', null, T().copyHint);
  codeSlip.face.append(codeLabel, codeText, codeHint);
  let copyTimer = 0;
  codeSlip.root.addEventListener('click', async () => {
    if (!o?.code) return;
    const link = o.link ?? o.code;
    let ok = true;
    try { await navigator.clipboard.writeText(link); } catch { ok = false; }
    clearTimeout(copyTimer);
    txt(codeHint, ok ? T().copied : link);
    codeSlip.root.classList.toggle('is-copied', ok);
    codeSlip.bump(0.4);
    copyTimer = window.setTimeout(() => { txt(codeHint, T().copyHint); codeSlip.root.classList.remove('is-copied'); }, 2600);
  });

  // --- seats ---
  const seatsEl = h('div', 'seats');
  let seats: Seat[] = [];

  function buildSeats(n: number) {
    for (const s of seats) s.el.remove();
    seats = [];
    for (let i = 0; i < n; i++) {
      const empty = h('div', 'seat-empty', null, h('span', null, null, T().freeSeat));
      const seat: Seat = { el: h('div', 'seat', null, empty), id: null, card: null };
      seats.push(seat);
      seatsEl.append(seat.el);
    }
  }

  function fillSeat(seat: Seat, p: PlayerInfo, animate: boolean) {
    const card = slip({ paper: 'white', cls: 'seat-card', cut: 8, maxTilt: 3, sticker: true });
    const av = virusAvatar(p.color, p.skin, 110, 'seat-av');
    const name = h('span', 'seat-name');
    const tag = h('span', 'seat-tag');
    // The own card has arrows: try on another skin while waiting.
    const turn = (d: number) => {
      const b = h('button', 'seat-arrow', { type: 'button', 'aria-label': d < 0 ? T().prevSkin : T().nextSkin, title: T().anotherSkin }, d < 0 ? '<' : '>');
      b.addEventListener('click', () => {
        const worn = o?.players.find((q) => q.id === p.id)?.skin, i = SKINS.findIndex((s) => s.id === worn);
        playSound('press');
        cb.onSkin(SKINS[(i + d + SKINS.length) % SKINS.length].id);
      });
      return b;
    };
    card.face.append(o?.selfId === p.id ? h('div', 'seat-look', null, turn(-1), av.el, turn(1)) : av.el, name, tag);
    seat.el.append(card.root);
    Object.assign(seat, { id: p.id, card, av, name, tag });
    updateSeat(seat, p);
    if (animate) card.slap(rand(0, 80));
  }

  function updateSeat(seat: Seat, p: PlayerInfo) {
    const self = o?.selfId === p.id;
    txt(seat.name!, p.name || 'virus');
    seat.name!.title = p.name;
    seat.av!.setLook(p.color, p.skin);
    setPlayerVars(seat.card!.root, p.color);
    const tag = [p.host ? T().hostTag : '', self ? T().youTag : ''].filter(Boolean).join(' · ');
    txt(seat.tag!, tag);
    seat.tag!.hidden = !tag;
    seat.card!.root.classList.toggle('is-self', self);
  }

  function syncPlayers(players: PlayerInfo[], animate: boolean) {
    const want = new Map(players.map((p) => [p.id, p]));
    for (const seat of seats) {
      if (seat.id && !want.has(seat.id)) {
        seat.card?.tear();
        Object.assign(seat, { id: null, card: null });
      }
    }
    for (const p of players) {
      const at = seats.find((s) => s.id === p.id);
      if (at) { updateSeat(at, p); continue; }
      const free = seats.findIndex((s) => !s.id);
      if (free < 0) continue;
      fillSeat(seats[free], p, animate);
    }
  }

  // --- bottom ---
  const bottom = h('div', 'lobby-bottom');
  const startBtn = slipButton(T().start, { paper: 'yellow', size: 'big', tilt: -2 });
  startBtn.root.addEventListener('click', () => cb.onStart());
  const waitSlip = slip({ paper: 'white', tilt: 1.5, cls: 'wait-note', cut: 7 });
  waitSlip.face.append(loader(), h('span', null, null, T().waitHost));
  const leaveBtn = slipButton(T().leave, { paper: 'white', size: 'small', tilt: 3 });
  leaveBtn.root.addEventListener('click', () => cb.onLeave());
  let hostShown: boolean | null = null;

  function syncBottom(isHost: boolean, animate: boolean) {
    if (hostShown === isHost) return;
    const out = hostShown === null ? null : hostShown ? startBtn : waitSlip;
    hostShown = isHost;
    const next = isHost ? startBtn : waitSlip;
    if (out) out.root.remove();
    bottom.prepend(next.root);
    if (animate) next.slap(0);
  }

  bottom.append(leaveBtn.root);
  el.append(codeSlip.root, seatsEl, bottom);

  return {
    kind: 'lobby',
    el,
    update(next) {
      o = next;
      const solo = next.code === null;
      txt(codeText, solo ? T().solo : next.code!);
      codeSlip.root.classList.toggle('is-solo', solo);
      codeHint.hidden = solo;
      codeLabel.hidden = solo;
      (codeSlip.root as HTMLButtonElement).disabled = solo;
      const n = Math.max(1, next.maxPlayers | 0, next.players.length);
      if (n !== seats.length) buildSeats(n);
      syncPlayers(next.players, entered);
      syncBottom(next.isHost, entered);
    },
    enter() {
      entered = true;
      codeSlip.slap(0);
      seats.forEach((s, i) => s.card?.slap(220 + i * 90, { sound: i === 0 }));
      seatsEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 150, fill: 'backwards' });
      (hostShown ? startBtn : waitSlip).slap(520);
      leaveBtn.slap(620, { sound: false, from: 1.3 });
    },
    destroy() { clearTimeout(copyTimer); },
  };
}
