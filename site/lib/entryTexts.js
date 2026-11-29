// Testi delle voci ricavati dagli ID (docs/UX.md §16). Modulo puro: niente DOM, niente rete.

export const PREPARING_TEXT = 'testo in preparazione…';

export function missingTexts(entry) {
  const missing = [];
  if (typeof entry.prefix_text !== 'string' || entry.prefix_text === '') {
    missing.push('prefix_text');
  }
  if (typeof entry.expected_text !== 'string' || entry.expected_text === '') {
    missing.push('expected_text');
  }
  return missing;
}

export function previewText(entry) {
  return typeof entry.prefix_text === 'string' && entry.prefix_text !== ''
    ? entry.prefix_text
    : PREPARING_TEXT;
}

export function tokenizerPlan(loadedModels) {
  return loadedModels > 0 ? 'model' : 'standalone';
}
