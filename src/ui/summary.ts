import type { RunSummary } from '../core/types';
import type { UiCallbacks } from './api';
import { virusAvatar } from './avatar';
import { loader } from './connecting';
import { fmtTime, h } from './dom';
import type { Screen } from './screen';
import { slip, slipButton } from './slip';

export type SummaryOpts = RunSummary & { isHost: boolean; selfId: string };

function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const a = Math.abs(n);
  if (a >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (a >= 1e4) return (n / 1e3).toFixed(1) + 'k';
  return String(Math.round(n));
}

export function createSummary(cb: UiCallbacks): Screen<SummaryOpts> {
  const el = h('div', 'screen screen-summary');
  const head = slip({ paper: 'ink', tilt: -2, cls: 'sum-head', cut: 10, sticker: true });
  const killer = h('span', 'sum-killer');
  head.face.append(h('span', 'sum-kicker', null, 'Deleted by'), killer);

  const card = slip({ paper: 'white', tilt: 0.8, cls: 'summary-card', cut: 12 });
  const tier = h('b', 'sum-stat-v');
  const time = h('b', 'sum-stat-v');
  const count = h('b', 'sum-stat-v');
  const bosses = h('ul', 'sum-bosses');
  const table = h('table', 'sum-table');
  card.face.append(
    h('div', 'sum-stats', null,
      h('span', 'sum-stat', null, tier, h('span', 'sum-stat-k', null, 'tier')),
      h('span', 'sum-stat', null, time, h('span', 'sum-stat-k', null, 'time')),
      h('span', 'sum-stat', null, count, h('span', 'sum-stat-k', null, 'bosses deleted'))),
    bosses,
    table,
  );

  const bottom = h('div', 'summary-bottom');
  const backBtn = slipButton('Back to lobby', { paper: 'yellow', size: 'big', tilt: -2 });
  backBtn.root.addEventListener('click', () => cb.onBackToLobby());
  const waitNote = slip({ paper: 'white', tilt: 2, cls: 'wait-note', cut: 7 });
  waitNote.face.append(loader(), h('span', null, null, 'waiting for the host'));
  const leaveBtn = slipButton('Leave', { paper: 'white', size: 'small', tilt: 3 });
  leaveBtn.root.addEventListener('click', () => cb.onLeave());
  el.append(head.root, card.root, bottom);

  return {
    kind: 'summary',
    el,
    update(s) {
      killer.textContent = s.killer || 'nobody';
      killer.title = s.killer;
      tier.textContent = String(s.tier);
      time.textContent = fmtTime(s.time);
      count.textContent = String(s.bosses.length);
      bosses.replaceChildren(...s.bosses.map((b) => h('li', 'sum-boss', null, b)));
      bosses.hidden = !s.bosses.length;
      const th = (t: string) => h('th', null, null, t);
      const headRow = h('tr', null, null, h('th', null, null, ''), h('th', 'sum-th-name', null, ''),
        th('distance'), th('laps'), th('hits'), th('deleted'), th('revives'));
      const rows = s.players.map((p) => {
        const name = h('td', 'sum-name', null, h('span', null, null, p.name || 'virus'));
        name.title = p.name;
        return h('tr', p.id === s.selfId ? 'is-self' : null, null,
          h('td', 'sum-av', null, virusAvatar(p.color, p.skin, 40).el), name,
          h('td', null, null, fmtNum(p.distance)), h('td', null, null, fmtNum(p.laps)), h('td', null, null, fmtNum(p.hits)),
          h('td', null, null, fmtNum(p.deaths)), h('td', null, null, fmtNum(p.revives)));
      });
      table.replaceChildren(h('thead', null, null, headRow), h('tbody', null, null, ...rows));
      bottom.replaceChildren(s.isHost ? backBtn.root : waitNote.root, leaveBtn.root);
    },
    enter() {
      head.slap(0);
      card.slap(150, { sound: false });
      (bottom.firstElementChild === backBtn.root ? backBtn : waitNote).slap(400);
      leaveBtn.slap(480, { sound: false, from: 1.3 });
    },
  };
}
