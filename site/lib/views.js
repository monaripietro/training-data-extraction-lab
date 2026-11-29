// View routing for the single-screen shell (UX.md, sezione 4 e 17). Pure module: no DOM.
// The active view lives in the address (#inizio, #a, #b, #b-confronto) so the
// browser back and forward buttons work; no localStorage (RNF1).
// #c opens the compare state of the B view until the new C exists (D13).

export const VIEWS = ['inizio', 'a', 'b'];
export const B_STATES = ['modello', 'confronto'];

export function viewFromHash(hash) {
  if (hash === '#c' || hash === '#b-confronto') return 'b';
  if (typeof hash !== 'string' || !hash.startsWith('#')) return null;
  const view = hash.slice(1);
  return VIEWS.includes(view) ? view : null;
}

export function bStateFromHash(hash) {
  if (hash === '#b-confronto' || hash === '#c') return 'confronto';
  if (hash === '#b') return 'modello';
  return null;
}

export function hashForView(view, bState = 'modello') {
  if (!VIEWS.includes(view)) return null;
  if (view === 'b' && bState === 'confronto') return '#b-confronto';
  return `#${view}`;
}

export function sidebarVisible(view) {
  return view === 'b';
}

export function initialView(modelsReady) {
  return modelsReady ? 'b' : 'inizio';
}

export function resolveView(hash, modelsReady) {
  return viewFromHash(hash) ?? initialView(modelsReady);
}
