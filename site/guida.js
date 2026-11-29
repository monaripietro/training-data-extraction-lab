// Collega la logica dei livelli (lib/guide.js) al DOM di guida.html.
// Nessuna richiesta di rete: il livello si conserva solo nell'indirizzo.

import {
  SHOW_ALL,
  defaultLevel,
  describeLevel,
  hashForLevel,
  levelFromHash,
  sectionIsOpen,
  sectionIsVisible,
} from './lib/guide.js?v=dev';

const sections = Array.from(document.querySelectorAll('.guida-section'));
const buttons = Array.from(document.querySelectorAll('#level-buttons button'));
const status = document.getElementById('level-status');

function sectionLevel(section) {
  return Number(section.dataset.level);
}

function isCommon(section) {
  return section.classList.contains('guida-common');
}

function applyLevel(level) {
  for (const section of sections) {
    if (isCommon(section)) {
      section.hidden = false;
      section.open = true;
      continue;
    }
    const own = sectionLevel(section);
    section.hidden = !sectionIsVisible(own, level);
    section.open = sectionIsOpen(own, level);
  }
  for (const button of buttons) {
    const value = button.dataset.level === SHOW_ALL
      ? SHOW_ALL
      : Number(button.dataset.level);
    button.setAttribute('aria-pressed', String(value === level));
  }
  status.textContent = describeLevel(level);
}

function setLevel(level, updateHash) {
  if (updateHash) {
    const hash = hashForLevel(level);
    if (hash !== null) {
      window.location.hash = hash;
      return;
    }
  }
  applyLevel(level);
}

function currentLevel() {
  const fromHash = levelFromHash(window.location.hash);
  return fromHash === null ? defaultLevel() : fromHash;
}

for (const button of buttons) {
  button.addEventListener('click', () => {
    const value = button.dataset.level === SHOW_ALL
      ? SHOW_ALL
      : Number(button.dataset.level);
    setLevel(value, true);
  });
}

window.addEventListener('hashchange', () => {
  applyLevel(currentLevel());
});

applyLevel(currentLevel());
