/** Dev-only: /music-preview.html plays the groove of a fight in every phase and key, every effect of the game, and the sound of the intro. */
import { AUDIO } from '../config/audio';
import { IntroSound } from '../intro/sound';
import { Audio, type Sfx } from './sfx';

const GROUPS: [string, [Sfx, string][]][] = [
  ['Атаки', [['tele', 'Предупреждение'], ['strike', 'Удар атаки'], ['strikeBig', 'Большой удар'], ['drain', 'Зона урона']]],
  ['Машина', [['boost', 'Буст'], ['bump', 'Бамп'], ['wall', 'Стена'], ['lap', 'Круг'], ['ability', 'Способность']]],
  ['Игрок', [['hit', 'Попали'], ['shield', 'Щит'], ['death', 'Смерть'], ['revive', 'Воскрешение'], ['free', 'Свободен']]],
  ['Босс', [['bossIn', 'Выход босса'], ['tier', 'Новый тир'], ['phase', 'Смена фазы'], ['bossOut', 'Босс удалён'], ['over', 'Конец забега']]],
  ['Интерфейс', [['hover', 'Наведение'], ['press', 'Нажатие'], ['slap', 'Шлепок листа'], ['tear', 'Разрыв']]],
];
/** How often each effect fires per second while the fake fight runs. */
const FIGHT: [Sfx, number][] = [['bump', 0.5], ['tele', 0.35], ['strike', 0.3], ['boost', 0.25], ['drain', 0.4], ['lap', 0.15], ['wall', 0.1], ['hit', 0.1]];

const audio = new Audio();
audio.muted = false; // the preview ignores the game's mute switch and does not change it
let level = 0;
let tier = 1;
let fight = false;
let intro: IntroSound | null = null;

const app = document.getElementById('app')!;
app.innerHTML = `
  <header>
    <h1>Звук игры</h1>
    <p class="lead">Фанк боя, все эффекты и звук интро. Числа громкости и темпа лежат в src/config/audio.ts.</p>
  </header>
  <section>
    <h2>Музыка боя</h2>
    <div class="row">
      <button data-level="0"><kbd>0</kbd>Тишина</button>
      ${[1, 2, 3].map((n) => `<button data-level="${n}"><kbd>${n}</kbd>Фаза ${n}</button>`).join('')}
    </div>
    <div class="row" style="margin-top:12px">
      ${AUDIO.keys.map((k, i) => `<button data-tier="${i + 1}">Тир ${i + 1}<span>${k > 0 ? '+' : ''}${k} полутон.</span></button>`).join('')}
    </div>
    <p class="hint">Фаза добавляет слои, тир меняет тональность. Смена тональности слышна со следующей ноты.</p>
  </section>
  <section>
    <h2>Громкость</h2>
    <div class="row"><label>Тот же ползунок, что в меню игры <input id="vol" type="range" min="0" max="1" step="0.01" value="${audio.volume}" /></label></div>
    <p class="hint">Сохраняется в браузере вместе с игрой. Середина — громкость по умолчанию.</p>
  </section>
  <section>
    <h2>Эффекты</h2>
    ${GROUPS.map(([name, list]) => `<div class="row" style="margin-bottom:10px"><b class="group">${name}</b>${list.map(([id, label]) => `<button data-fx="${id}">${label}</button>`).join('')}</div>`).join('')}
    <div class="row"><label><input id="fight" type="checkbox" /> <kbd>B</kbd>Бой сам: эффекты сыплются, как в матче</label></div>
    <p class="hint">Все эффекты настроены в тональность музыки. Предупреждение и круг ждут ближайшую долю (до 0,13 с), остальное звучит сразу.</p>
  </section>
  <section>
    <h2>Интро</h2>
    <div class="row"><button data-intro="1">Сыграть звук интро без картинки</button><button data-intro="">Стоп</button></div>
    <p class="hint">С картинкой: открой игру с параметром <b>?intro</b>.</p>
  </section>`;

function paint() {
  for (const b of app.querySelectorAll<HTMLButtonElement>('button[data-level]')) b.classList.toggle('on', Number(b.dataset.level) === level);
  for (const b of app.querySelectorAll<HTMLButtonElement>('button[data-tier]')) b.classList.toggle('on', Number(b.dataset.tier) === tier);
  (document.getElementById('fight') as HTMLInputElement).checked = fight;
}
function setLevel(n: number) {
  if (n && level && n !== level) audio.play('phase');
  level = n;
  audio.music(level, tier);
  paint();
}

app.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (!b) return;
  const d = b.dataset;
  b.blur(); // otherwise Space would press the focused button again
  if (d.level) setLevel(Number(d.level));
  else if (d.tier) { tier = Number(d.tier); audio.music(level, tier); paint(); }
  else if (d.fx) audio.play(d.fx as Sfx);
  else if (d.intro !== undefined) { intro?.stop(); intro = null; if (d.intro) { setLevel(0); intro = IntroSound.play(audio.gain); } }
});
document.getElementById('vol')!.addEventListener('input', (e) => audio.setVolume(Number((e.target as HTMLInputElement).value)));
document.getElementById('fight')!.addEventListener('change', (e) => { fight = (e.target as HTMLInputElement).checked; });
addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); setLevel(0); }
  else if (k >= '0' && k <= '3') setLevel(Number(k));
  else if (k === 'b') { fight = !fight; paint(); }
});

setInterval(() => audio.update(), 25);
setInterval(() => { if (fight) for (const [id, perSecond] of FIGHT) if (Math.random() < perSecond * 0.2) audio.play(id, 0.3 + Math.random() * 0.7); }, 200);
paint();
