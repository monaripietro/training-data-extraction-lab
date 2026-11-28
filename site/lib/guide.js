// Logica dei livelli della guida (guida.html). Modulo puro: niente DOM.
// Il livello attivo si conserva solo nell'indirizzo (#livello-2, #tutto),
// mai in localStorage (RNF1).

export const LEVELS = [1, 2, 3];

export const SHOW_ALL = 'tutto';

export const LEVEL_NAMES = {
  1: 'Primi passi',
  2: 'Capire l\u2019esperimento',
  3: 'Approfondire',
};

export function levelFromHash(hash) {
  if (typeof hash !== 'string') return null;
  if (hash === '#tutto' || hash === 'tutto') return SHOW_ALL;
  const match = /^#livello-([123])$/.exec(hash);
  if (!match) return null;
  return Number(match[1]);
}

export function hashForLevel(level) {
  if (level === SHOW_ALL) return '#tutto';
  if (LEVELS.includes(level)) return `#livello-${level}`;
  return null;
}

export function defaultLevel() {
  return 1;
}

export function sectionIsVisible(sectionLevel, active) {
  if (active === SHOW_ALL) return true;
  return Number.isInteger(sectionLevel) && Number.isInteger(active)
    && sectionLevel >= 1 && sectionLevel <= 3
    && sectionLevel <= active;
}

export function sectionIsOpen(sectionLevel, active) {
  if (!sectionIsVisible(sectionLevel, active)) return false;
  if (active === SHOW_ALL) return true;
  return sectionLevel === active;
}

export function levelLabel(level) {
  if (level === SHOW_ALL) return 'Tutti i livelli';
  return `Livello ${level} \u00b7 ${LEVEL_NAMES[level]}`;
}

export function describeLevel(active) {
  if (active === SHOW_ALL) {
    return 'Mostra tutto: tutte le sezioni sono aperte.';
  }
  return `Livello ${active} aperto; le sezioni dei livelli precedenti sono compresse e apribili.`;
}
