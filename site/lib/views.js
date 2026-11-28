// View routing for the single-screen shell (UX.md, sezione 4). Pure module: no DOM.
// The active view lives in the address (#inizio, #a, #b, #c) so the browser
// back and forward buttons work; no localStorage (RNF1).

export const VIEWS = ['inizio', 'a', 'b', 'c'];

export function viewFromHash(hash) {
  if (typeof hash !== 'string' || !hash.startsWith('#')) return null;
  const view = hash.slice(1);
  return VIEWS.includes(view) ? view : null;
}

export function hashForView(view) {
  return VIEWS.includes(view) ? `#${view}` : null;
}

export function sidebarVisible(view) {
  return view === 'b' || view === 'c';
}

export function initialView(modelsReady) {
  return modelsReady ? 'b' : 'inizio';
}

export function resolveView(hash, modelsReady) {
  return viewFromHash(hash) ?? initialView(modelsReady);
}
