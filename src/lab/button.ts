import './button.css';

/** The way into the attack lab from the menu. Apart from the lab itself, so that the lab and the candidates are loaded only when it is opened. */
export function labButton(open: () => void) {
  const b = document.createElement('button');
  b.className = 'lab-open';
  b.textContent = 'Attack lab';
  b.title = 'Каталог всех атак и кандидатов с оценками и заметками, целый бой с выбранным боссом. Только на dev-сервере';
  b.addEventListener('click', open);
  document.body.append(b);
  return b;
}
