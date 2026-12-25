/** Dev-only: intro-preview.html scrubs through the intro. &t=7.5 opens at a moment, &bare hides the bar, &color=0..39, &skin, &eyes. Space plays, arrows step 0.05 s. */
import '@fontsource/rubik/900-italic.css';
import { INTRO } from '../config/intro';
import { eyesOf, skinOf } from '../config/skins';
import { Film } from './film';

const q = new URLSearchParams(location.search), $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const film = new Film($<HTMLCanvasElement>('cv')), range = $<HTMLInputElement>('t'), time = $('time');
let t = Number(q.get('t') ?? 0), playing = false, last = 0;
film.setLook({ color: Number(q.get('color') ?? 0), skin: skinOf(q.get('skin')), eyes: eyesOf(q.get('eyes')) });
range.max = String(INTRO.end);
$('bar').hidden = q.has('bare');
if (q.has('bare')) $('bar').style.display = 'none';
const show = (v: number) => { t = Math.max(0, Math.min(INTRO.end, v)); range.value = String(t); time.textContent = t.toFixed(2) + ' s'; film.draw(t); };
const size = () => { film.resize(innerWidth, innerHeight, devicePixelRatio); show(t); };
addEventListener('resize', size);
range.addEventListener('input', () => { playing = false; show(Number(range.value)); });
const toggle = () => { playing = !playing; if (playing && t >= INTRO.end) t = 0; last = performance.now(); if (playing) requestAnimationFrame(loop); };
const loop = (now: number) => { if (!playing) return; show(t + (now - last) / 1000); last = now; if (t >= INTRO.end) playing = false; else requestAnimationFrame(loop); };
$('play').addEventListener('click', (e) => { toggle(); (e.target as HTMLElement).blur(); });
addEventListener('keydown', (e) => { if (e.key === ' ') { e.preventDefault(); toggle(); } if (e.key === 'ArrowRight') { playing = false; show(t + 0.05); } if (e.key === 'ArrowLeft') { playing = false; show(t - 0.05); } });
(window as any).show = show;
void document.fonts.load('900 italic 20px Rubik').catch(() => {}).then(size);
