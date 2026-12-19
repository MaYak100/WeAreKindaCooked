// Direction variants of the shared attacks: see WAYS in config/game.ts. Nothing here is in the game.
// One attack, four faces: everything from one side, from two opposite sides, from two perpendicular sides, every object from a random
// side. One side is the easiest to read, so every next face has less of something else: fewer bullets or strips, wider openings.
// The numbers of the attack as it is in the game stay with the face the game uses; the other faces are scaled from it.
// Walls have the same four faces in drafts/firewall.ts (walls_one, walls_opp, walls_lattice, walls_any), under the same heading in the lab.
import { draft } from '../../config/drafts';
import type { Draft } from '../../config/drafts';
import type { Knobs } from '../engine';

const group = 'Направления';
const add = (boss: Draft['boss'], id: string, name: string, cls: Draft['cls'], mod: string, knobs: Knobs, idea: string, sizes?: ('back' | 'normal' | 'heavy')[]) =>
  draft({ boss, id: `ways_${id}`, name, kind: 'variant', cls, group, idea, move: { mod, knobs, ...(sizes ? { sizes } : {}) } });

// ---------------------------------------------------------------- Bullet Rain: the fewer bullets, the more sides
add('firewall', 'rain_1', 'Bullet Rain: One Side', 'small', 'rain', { ways: 1 },
  'Все пули с одной стороны. Самый читаемый вариант, поэтому пуль больше всего: 1,25 от дождя в игре (это «1» на шкале).');
add('firewall', 'rain_2', 'Bullet Rain: Two Sides', 'small', 'rain', { ways: 2 },
  'С двух противоположных сторон навстречу, как сейчас в игре: 0,8 от пуль одностороннего.');
add('firewall', 'rain_3', 'Bullet Rain: Crossing', 'small', 'rain', { ways: 3 },
  'С двух перпендикулярных сторон: один поток вдоль, другой поперёк, пути пересекаются под прямым углом. Пуль 0,8 от одностороннего.');
add('firewall', 'rain_4', 'Bullet Rain: Any Side', 'small', 'rain', { ways: 4 },
  'Каждая пуля со случайной из четырёх сторон. Пуль 0,7 от одностороннего.');

// ---------------------------------------------------------------- Tidal Wave: two or three waves, the openings get wider
const tidal: Knobs = { count: { size: [2, 2, 3] } };
add('gc', 'tidal_1', 'Tidal Wave: One Side', 'bands', 'tidal', { ...tidal, ways: 1 },
  'Две волны (на тяжёлой три) с одной стороны, проход каждый раз в новом месте. Проход самый узкий: 62 на обычной, 60 на тяжёлой.');
add('gc', 'tidal_2', 'Tidal Wave: Two Sides', 'bands', 'tidal', { ...tidal, ways: 2 },
  'Волны по очереди с противоположных сторон, как сейчас в игре на тяжёлой. Проход 64.');
add('gc', 'tidal_3', 'Tidal Wave: Crossing', 'bands', 'tidal', { ...tidal, ways: 3 },
  'Волны по очереди вдоль и поперёк арены. Проход 64, у лежачей волны шире по пропорции арены.');
add('gc', 'tidal_4', 'Tidal Wave: Any Side', 'bands', 'tidal', { ...tidal, ways: 4 },
  'Каждая волна со случайной из четырёх сторон. Проход самый широкий: 65 на обычной, 66 на тяжёлой.');

// ---------------------------------------------------------------- Conveyor: the gaps between the things get wider
add('chatgpt', 'belts_1', 'Conveyor: One Way', 'bands', 'belts', { ways: 1 },
  'Все ленты едут в одну сторону: поток, по которому можно плыть или идти против него. Зазоры между предметами самые узкие (88 на обычной, 78 на тяжёлой).');
add('chatgpt', 'belts_2', 'Conveyor: Opposite', 'bands', 'belts', { ways: 2 },
  'Соседние ленты навстречу друг другу, как сейчас в игре. Зазоры 91 и 83.');
add('chatgpt', 'belts_3', 'Conveyor: Crossroads', 'bands', 'belts', { ways: 3 },
  'Половина лент вдоль арены, половина поперёк: предметы пересекаются на перекрёстках. Лент каждого направления вдвое меньше, зазоры 91 и 83.');
add('chatgpt', 'belts_4', 'Conveyor: Any Way', 'bands', 'belts', { ways: 4 },
  'У каждой ленты своё случайное направление: соседние могут ехать и вместе, и навстречу. Зазоры самые широкие (93 и 86).');

// ---------------------------------------------------------------- Tokens: rows of words
add('claude', 'tokens_1', 'Tokens: One Way', 'bands', 'tokens', { ways: 1 },
  'Все строки текста едут в одну сторону, как бегущая строка. Пробелы между словами самые узкие (65 на обычной, 57 на тяжёлой).');
add('claude', 'tokens_2', 'Tokens: Opposite', 'bands', 'tokens', { ways: 2 },
  'Соседние строки навстречу, как сейчас в игре. Пробелы 67 и 61.');
add('claude', 'tokens_4', 'Tokens: Any Way', 'bands', 'tokens', { ways: 4 },
  'У каждой строки своё случайное направление. Пробелы самые широкие (68 и 63).');

// ---------------------------------------------------------------- Comb: the strips stand further apart
add('firewall', 'comb_1', 'Comb: Same Axis', 'flash', 'comb', { ways: 1 },
  'Оба удара полосами вдоль одной оси, как сейчас в игре: второй удар приходится в промежутки первого. Шаг полос 111 на обычной, 74 на тяжёлой.');
add('firewall', 'comb_3', 'Comb: Crosshatch', 'flash', 'comb', { ways: 3 },
  'Первый удар полосами в одну сторону, второй поперёк. Уходить надо уже не вбок, а по диагонали; полос 0,8 от обычного (шаг 139 и 93).');
add('firewall', 'comb_4', 'Comb: Any Axis', 'flash', 'comb', { ways: 4 },
  'Ось каждого удара случайная: заранее не знаешь, вдоль или поперёк ляжет второй. Полос 0,7 от обычного (шаг 159 и 106).');

// ---------------------------------------------------------------- Ring Wave: out and in. Two rings at least, so no back size.
const ring: ('normal' | 'heavy')[] = ['normal', 'heavy'];
add('mcafee', 'ring_1', 'Ring Wave: Outward', 'bands', 'ring', { ways: 1 },
  'Все кольца от босса наружу, как сейчас в игре у большинства боссов. Щель 77 на обычной, 70 на тяжёлой.', ring);
add('mcafee', 'ring_2', 'Ring Wave: In and Out', 'bands', 'ring', { ways: 2 },
  'Кольца по очереди: одно от босса наружу, следующее от краёв к боссу. Они встречаются на полпути, и щели надо пройти почти подряд. Щель шире: 80 и 75.', ring);
add('mcafee', 'ring_4', 'Ring Wave: Either Way', 'bands', 'ring', { ways: 4 },
  'Каждое кольцо случайно наружу или внутрь. Щель самая широкая: 81 и 77.', ring);
