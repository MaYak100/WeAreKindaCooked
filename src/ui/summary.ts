import { assignTags } from '../core/awards';
import type { RunSummary } from '../core/types';
import { T } from '../text';
import type { UiCallbacks } from './api';
import { bossAvatar, bossTornAvatar, virusAvatar } from './avatar';
import { fillBuild } from './build';
import { loader } from './connecting';
import { scriptsEl, fmtTime, h } from './dom';
import type { Screen } from './screen';
import { slip, slipButton } from './slip';
import { tagSticker, tagTooltip } from './tags';
import './summary.css';

export type SummaryOpts = RunSummary & { isHost: boolean; selfId: string; scripts?: number };

function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const a = Math.abs(n);
  const dec = (x: number) => (T().thousand === 'k' ? x.toFixed(1) : x.toFixed(1).replace('.', ','));
  if (a >= 1e6) return dec(n / 1e6) + T().million;
  if (a >= 1e4) return dec(n / 1e3) + T().thousand;
  return String(Math.round(n));
}

export function createSummary(cb: UiCallbacks): Screen<SummaryOpts> {
  const el = h('div', 'screen screen-summary');
  const head = slip({ paper: 'ink', tilt: -2, cls: 'sum-head', cut: 10, sticker: true });
  const killer = h('span', 'sum-killer');
  const killerIcon = h('span', 'sum-killer-icon');
  head.face.append(h('span', 'sum-kicker', null, T().deletedBy), h('span', 'sum-killer-row', null, killerIcon, killer));

  const card = slip({ paper: 'white', tilt: 0.8, cls: 'summary-card', cut: 12 });
  const tier = h('b', 'sum-stat-v');
  const time = h('b', 'sum-stat-v');
  const count = h('b', 'sum-stat-v');
  const scripts = h('b', 'sum-stat-v'), scriptStat = h('span', 'sum-stat', null, scripts, h('span', 'sum-stat-k', null, T().scripts));
  const bosses = h('ul', 'sum-bosses', { 'aria-label': T().deletedBosses });
  const table = h('table', 'sum-table');
  card.face.append(
    h('div', 'sum-stats', null,
      h('span', 'sum-stat', null, tier, h('span', 'sum-stat-k', null, T().tier)),
      h('span', 'sum-stat', null, time, h('span', 'sum-stat-k', null, T().time)),
      h('span', 'sum-stat', null, count, h('span', 'sum-stat-k', null, T().bossesDeleted)),
      scriptStat),
    bosses,
    table,
  );

  const bottom = h('div', 'summary-bottom');
  const backBtn = slipButton(T().backToLobby, { paper: 'yellow', size: 'big', tilt: -2 });
  backBtn.root.addEventListener('click', () => cb.onBackToLobby());
  const waitNote = slip({ paper: 'white', tilt: 2, cls: 'wait-note', cut: 7 });
  waitNote.face.append(loader(), h('span', null, null, T().waitHost));
  const leaveBtn = slipButton(T().leave, { paper: 'white', size: 'small', tilt: 3 });
  leaveBtn.root.addEventListener('click', () => cb.onLeave());
  el.append(head.root, card.root, bottom);
  const tip = tagTooltip(el);

  return {
    kind: 'summary',
    el,
    update(s) {
      tip.hide();
      killer.textContent = s.killer || T().nobody; // names stay English: 'Task Manager (CPU Graph)', 'The desktop'
      killer.title = s.killer;
      killerIcon.replaceChildren(...(s.killerId ? [bossAvatar(s.killerId, 96, 'sum-killer-av')] : []));
      killerIcon.hidden = !s.killerId;
      tier.textContent = String(s.tier);
      time.textContent = fmtTime(s.time);
      count.textContent = String(s.bosses.length);
      scriptStat.hidden = s.scripts === undefined;
      scripts.replaceChildren(scriptsEl(s.scripts ?? 0));
      // An older host sends plain names: those stay text chips.
      bosses.replaceChildren(...s.bosses.map((b) => typeof b === 'string'
        ? h('li', 'sum-boss', null, b)
        : h('li', 'sum-boss-torn', { title: b.name, 'aria-label': b.name }, bossTornAvatar(b.id, 64))));
      bosses.hidden = !s.bosses.length;

      const tags = assignTags(s.players.map((p) => ({ id: p.id, damage: p.damage ?? p.distance, revives: p.revives, laps: p.laps, hurt: p.hurt ?? p.hits })));
      const th = (t: string, title?: string) => h('th', null, title ? { title } : null, t);
      const headRow = h('tr', null, null, h('th', null, null, ''), h('th', 'sum-th-name', null, ''),
        th(T().colDamage, T().colDamageTitle), th(T().colLaps), th(T().colHits), th(T().colDeleted), th(T().colRevives));
      const rows = s.players.map((p, pi) => {
        const nm = h('span', 'sum-nm', null, p.name || 'virus');
        nm.title = p.name;
        const mine = tags[p.id] ?? [];
        const tagRow = h('span', 'sum-tags', null, ...mine.map((t, i) => tagSticker(t, pi * 3 + i)));
        tagRow.hidden = !mine.length;
        for (const t of tagRow.children) tip.attach(t as HTMLElement);
        const build = h('span', 'build sum-build');
        fillBuild(build, p.taken ?? []);
        const name = h('td', 'sum-name', null, h('span', 'sum-who', null, nm, tagRow), build);
        return h('tr', p.id === s.selfId ? 'is-self' : null, null,
          h('td', 'sum-av', null, virusAvatar(p, 40, 'av--front').el), name,
          h('td', null, null, fmtNum(p.damage ?? p.distance)), h('td', null, null, fmtNum(p.laps)), h('td', null, null, fmtNum(p.hits)),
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
