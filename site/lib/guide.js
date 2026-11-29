// Logica dei livelli della guida (guida.html). Modulo puro: niente DOM.
// Il livello attivo vive nel parametro ?livello=N dell'indirizzo (RNF1).

export const LEVELS = [1, 2, 3];

export const SHOW_ALL = 'tutto';

export const LEVEL_NAMES = {
  1: 'Primi passi',
  2: 'Capire l\u2019esperimento',
  3: 'Approfondire',
};

export function defaultLevel() {
  return SHOW_ALL;
}

export function levelFromSearch(search) {
  if (typeof search !== 'string') return null;
  const params = new URLSearchParams(
    search.startsWith('?') ? search.slice(1) : search
  );
  const raw = params.get('livello');
  if (raw === null || raw === '' || raw === 'tutto') return null;
  if (!LEVELS.includes(Number(raw))) return null;
  return Number(raw);
}

export function searchForLevel(level) {
  if (level === SHOW_ALL) return '';
  if (LEVELS.includes(level)) return `?livello=${level}`;
  return null;
}

export function legacyLevelFromHash(hash) {
  if (typeof hash !== 'string') return null;
  if (hash === '#tutto' || hash === 'tutto') return SHOW_ALL;
  const match = /^#livello-([123])$/.exec(hash);
  if (!match) return null;
  return Number(match[1]);
}

export function sectionIsVisible(sectionLevel, active) {
  if (active === SHOW_ALL) return true;
  return Number.isInteger(sectionLevel) && Number.isInteger(active)
    && sectionLevel >= 1 && sectionLevel <= 3
    && sectionLevel <= active;
}

export function filterForTarget(targetLevel, activeLevel) {
  if (targetLevel === null) return activeLevel;
  if (sectionIsVisible(targetLevel, activeLevel)) return activeLevel;
  return SHOW_ALL;
}

export function tocScrollTop(toc, linkTop, linkHeight) {
  if (!toc || typeof toc !== 'object') return null;
  const { scrollTop, clientHeight, scrollHeight, overflowY } = toc;
  if (overflowY !== 'auto' && overflowY !== 'scroll') return null;
  if (typeof scrollTop !== 'number' || typeof clientHeight !== 'number') return null;
  if (typeof scrollHeight !== 'number' || scrollHeight <= clientHeight) return null;
  const linkBottom = linkTop + linkHeight;
  if (linkTop - scrollTop < 0) {
    return Math.max(0, linkTop);
  }
  if (linkBottom - scrollTop > clientHeight) {
    return Math.min(scrollHeight - clientHeight, linkBottom - clientHeight);
  }
  return null;
}

export function levelLabel(level) {
  if (level === SHOW_ALL) return 'Tutti i livelli';
  return `Livello ${level} \u00b7 ${LEVEL_NAMES[level]}`;
}

export function describeLevel(active) {
  if (active === SHOW_ALL) {
    return 'Tutti i livelli: tutte le sezioni sono visibili.';
  }
  return `Livello ${active}: si vedono le sezioni dei livelli da 1 a ${active}.`;
}
